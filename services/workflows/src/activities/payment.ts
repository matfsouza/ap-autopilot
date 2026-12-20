import { advanceInvoice, invoices, payments, withTenant } from "@ap/db";
import { daysBetween, localDate, toLocalDate } from "@ap/domain";
import { ApplicationFailure } from "@temporalio/activity";
import { and, eq } from "drizzle-orm";
import type { InvoiceLifecycleInput } from "../shared.js";
import { SYSTEM_ACTOR, type ActivityDeps } from "./context.js";
import type { ScheduleResult } from "./types.js";

const DAY_MS = 24 * 3600 * 1000;

export const paymentKey = (invoiceId: string) => `pay:${invoiceId}`;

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

/** Stands in for the bank call. Only a scheduled payment can become paid, once. */
export async function executePayment(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  paymentId: string,
) {
  const now = deps.now();
  await withTenant(deps.db, input.tenantId, async (tx) => {
    await tx
      .update(payments)
      .set({ status: "paid", paidAt: now })
      .where(and(eq(payments.id, paymentId), eq(payments.status, "scheduled")));
    await advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        actor: SYSTEM_ACTOR,
        at: now,
        summary: "Payment sent",
      },
      ["paid"],
    );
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
