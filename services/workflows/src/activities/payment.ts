import {
  advanceInvoice,
  appendAudit,
  invoices,
  payments,
  suppliers,
  users,
  withTenant,
  type Tx,
} from "@ap/db";
import { canRetryPayment, daysBetween, localDate, toLocalDate } from "@ap/domain";
import { ApplicationFailure } from "@temporalio/activity";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  PaymentRejectedError,
  type PaymentHandle,
  type PaymentOrder,
  type PaymentState,
} from "../payments/provider.js";
import { policyForUser } from "../policy.js";
import type { InvoiceLifecycleInput, RetryOutcome } from "../shared.js";
import { loadApprovalState } from "./approval.js";
import { SYSTEM_ACTOR, type ActivityDeps } from "./context.js";
import type { PaymentProgress, ScheduleResult } from "./types.js";

const DAY_MS = 24 * 3600 * 1000;

export const paymentKey = (invoiceId: string) => `pay:${invoiceId}`;

/** What the provider sees as its idempotency key: one per attempt, so a retry after a failure is a new payment. */
export const paymentReference = (invoiceId: string, attempt: number) =>
  `pay-${invoiceId}-${attempt}`;

type PaymentRow = typeof payments.$inferSelect;

/**
 * Invariant 1, never pay twice: the idempotency key and the unique invoice id
 * on payments mean a retried activity finds the payment it already made.
 */
export async function schedulePayment(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
): Promise<ScheduleResult> {
  const now = deps.now();
  const today = toLocalDate(now);
  return withTenant(deps.db, input.tenantId, async (tx) => {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, input.invoiceId));
    if (!invoice) throw ApplicationFailure.nonRetryable("invoice not found", "NotFound");
    if (invoice.totalCentavos <= 0)
      throw ApplicationFailure.nonRetryable("cannot pay a zero invoice", "ZeroAmount");
    const due = invoice.dueDate && invoice.dueDate > today ? invoice.dueDate : today;

    await tx
      .insert(payments)
      .values({
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        idempotencyKey: paymentKey(invoice.id),
        amountCentavos: invoice.totalCentavos,
        scheduledFor: due,
      })
      .onConflictDoNothing();
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.idempotencyKey, paymentKey(invoice.id)));
    if (!payment) throw new Error("payment row vanished");

    await advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        actor: SYSTEM_ACTOR,
        at: now,
        summary: `Payment scheduled for ${payment.scheduledFor}`,
      },
      ["scheduled"],
    );
    const days = daysBetween(today, localDate(payment.scheduledFor));
    return {
      paymentId: payment.id,
      scheduledFor: payment.scheduledFor,
      waitMs: Math.max(0, days) * DAY_MS,
    };
  });
}

async function lockPayment(tx: Tx, paymentId: string): Promise<PaymentRow> {
  const [payment] = await tx
    .select()
    .from(payments)
    .where(eq(payments.id, paymentId))
    .for("update");
  if (!payment) throw ApplicationFailure.nonRetryable("payment not found", "NotFound");
  return payment;
}

async function orderFor(tx: Tx, payment: PaymentRow): Promise<PaymentOrder> {
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, payment.invoiceId));
  if (!invoice) throw ApplicationFailure.nonRetryable("invoice not found", "NotFound");
  const base = {
    reference: paymentReference(invoice.id, payment.attempt),
    amountCentavos: payment.amountCentavos,
    description: `AP Autopilot NF ${invoice.number || invoice.id.slice(0, 8)}`,
    payee: { name: invoice.supplierName, taxId: invoice.supplierCnpj },
  };
  if (invoice.linhaDigitavel) {
    return { ...base, instruction: { kind: "boleto", linhaDigitavel: invoice.linhaDigitavel } };
  }
  const [supplier] = invoice.supplierId
    ? await tx.select().from(suppliers).where(eq(suppliers.id, invoice.supplierId))
    : [];
  if (!supplier?.bankCode || !supplier.bankAgency || !supplier.bankAccount) {
    throw new PaymentRejectedError(
      "No boleto on the invoice and no bank account on the supplier to transfer to",
    );
  }
  return {
    ...base,
    payee: { name: supplier.name, taxId: supplier.cnpj },
    instruction: {
      kind: "transfer",
      bankCode: supplier.bankCode,
      branch: supplier.bankAgency,
      account: supplier.bankAccount,
    },
  };
}

const progress = (deps: ActivityDeps, status: PaymentRow["status"]): PaymentProgress => ({
  status: status === "scheduled" ? "processing" : status,
  pollAfterMs: deps.payments.pollAfterMs,
});

/**
 * The single place a payment becomes paid or failed, whether the news came from a webhook,
 * a poll or the answer to the submit itself. Only a processing payment moves, so a second
 * report of the same outcome changes nothing.
 */
async function settle(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  paymentId: string,
  state: Exclude<PaymentState, { status: "processing" }>,
): Promise<PaymentProgress> {
  const now = deps.now();
  return withTenant(deps.db, input.tenantId, async (tx) => {
    const payment = await lockPayment(tx, paymentId);
    if (payment.status !== "processing" && payment.status !== "scheduled") {
      return progress(deps, payment.status);
    }
    const data = {
      provider: deps.payments.name,
      providerPaymentId: payment.providerPaymentId,
      method: payment.method,
      attempt: payment.attempt,
    };
    const step = {
      tenantId: input.tenantId,
      invoiceId: input.invoiceId,
      actor: SYSTEM_ACTOR,
      at: now,
    };
    if (state.status === "paid") {
      await tx
        .update(payments)
        .set({ status: "paid", paidAt: new Date(state.paidAt) })
        .where(eq(payments.id, paymentId));
      await advanceInvoice(
        tx,
        { ...step, summary: `Payment confirmed by ${deps.payments.name}`, data },
        ["paid"],
      );
    } else {
      await tx
        .update(payments)
        .set({ status: "failed", failedAt: now, failureReason: state.reason })
        .where(eq(payments.id, paymentId));
      await advanceInvoice(
        tx,
        {
          ...step,
          summary: `Payment failed: ${state.reason}`,
          data: { ...data, reason: state.reason },
        },
        ["payment_failed"],
      );
    }
    return progress(deps, state.status);
  });
}

/**
 * Sends the payment on its due date. Safe to run again at any point: a payment that already
 * has a provider id is never sent twice, and one that was sent but not recorded (a crash
 * between the call and the commit) is found by the provider through its reference.
 */
export async function submitPayment(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  paymentId: string,
): Promise<PaymentProgress> {
  const provider = deps.payments;
  const now = deps.now();
  const prepared = await withTenant(deps.db, input.tenantId, async (tx) => {
    const payment = await lockPayment(tx, paymentId);
    if (payment.status === "paid" || payment.status === "failed" || payment.providerPaymentId) {
      return { done: payment.status };
    }
    try {
      const order = await orderFor(tx, payment);
      await tx
        .update(payments)
        .set({ status: "processing", provider: provider.name, submittedAt: now })
        .where(eq(payments.id, paymentId));
      return { order, attempt: payment.attempt };
    } catch (error) {
      if (error instanceof PaymentRejectedError) return { rejected: error.message };
      throw error;
    }
  });
  if ("done" in prepared) return progress(deps, prepared.done);
  if ("rejected" in prepared) {
    return settle(deps, input, paymentId, { status: "failed", reason: prepared.rejected });
  }

  let submitted;
  try {
    submitted = await provider.submit(prepared.order);
  } catch (error) {
    if (error instanceof PaymentRejectedError) {
      return settle(deps, input, paymentId, { status: "failed", reason: error.message });
    }
    throw error;
  }

  await withTenant(deps.db, input.tenantId, async (tx) => {
    const updated = await tx
      .update(payments)
      .set({ providerPaymentId: submitted.providerPaymentId, method: submitted.method })
      .where(and(eq(payments.id, paymentId), isNull(payments.providerPaymentId)))
      .returning({ id: payments.id });
    if (updated.length === 0) return;
    await appendAudit(tx, {
      tenantId: input.tenantId,
      invoiceId: input.invoiceId,
      type: "payment.submitted",
      actor: SYSTEM_ACTOR,
      occurredAt: now,
      payload: {
        summary: `Payment sent to ${provider.name} by ${submitted.method}`,
        provider: provider.name,
        providerPaymentId: submitted.providerPaymentId,
        method: submitted.method,
        reference: prepared.order.reference,
        attempt: prepared.attempt,
      },
    });
  });
  if (submitted.state.status === "processing") return progress(deps, "processing");
  return settle(deps, input, paymentId, submitted.state);
}

/** Asks the provider where a sent payment stands. Called after a webhook and when one is late. */
export async function checkPayment(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  paymentId: string,
): Promise<PaymentProgress> {
  const [payment] = await withTenant(deps.db, input.tenantId, (tx) =>
    tx.select().from(payments).where(eq(payments.id, paymentId)),
  );
  if (!payment) throw ApplicationFailure.nonRetryable("payment not found", "NotFound");
  if (payment.status === "paid" || payment.status === "failed") {
    return progress(deps, payment.status);
  }
  if (!payment.providerPaymentId || !payment.method) {
    return submitPayment(deps, input, paymentId);
  }
  const handle: PaymentHandle = {
    providerPaymentId: payment.providerPaymentId,
    method: payment.method,
    reference: paymentReference(payment.invoiceId, payment.attempt),
    amountCentavos: payment.amountCentavos,
  };
  const state = await deps.payments.status(handle);
  if (state.status === "processing") return progress(deps, "processing");
  return settle(deps, input, paymentId, state);
}

/**
 * A person sends a failed payment again, usually after fixing the supplier's bank details.
 * The same people who may not approve it may not resend it either.
 */
export async function retryPayment(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  paymentId: string,
  userId: string,
): Promise<RetryOutcome> {
  const now = deps.now();
  return withTenant(deps.db, input.tenantId, async (tx) => {
    const { invoice, forApproval, policy } = await loadApprovalState(
      tx,
      input.invoiceId,
      input.tenantId,
    );
    if (invoice.status !== "payment_failed") return { result: "denied", reason: "not_failed" };
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user) return { result: "denied", reason: "unknown_user" };
    const verdict = canRetryPayment(
      { userId: user.id, role: user.role },
      forApproval,
      policyForUser(policy, user.role, user.approvalLimitCentavos),
    );
    if (!verdict.allowed) return { result: "denied", reason: verdict.reason };

    const [retried] = await tx
      .update(payments)
      .set({
        status: "scheduled",
        attempt: sql`${payments.attempt} + 1`,
        method: null,
        provider: null,
        providerPaymentId: null,
        submittedAt: null,
        failedAt: null,
        failureReason: null,
      })
      .where(and(eq(payments.id, paymentId), eq(payments.status, "failed")))
      .returning({ attempt: payments.attempt });
    if (!retried) return { result: "denied", reason: "not_failed" };
    await advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        actor: `user:${user.id}`,
        at: now,
        summary: `Payment sent again by ${user.role}`,
        data: { attempt: retried.attempt },
      },
      ["scheduled"],
    );
    return { result: "retrying" };
  });
}

export async function markReconciled(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  bankTransactionId: string,
) {
  await withTenant(deps.db, input.tenantId, (tx) =>
    advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        actor: SYSTEM_ACTOR,
        at: deps.now(),
        summary: "Matched to a bank statement line",
        data: { bankTransactionId },
      },
      ["reconciled"],
    ),
  );
}
