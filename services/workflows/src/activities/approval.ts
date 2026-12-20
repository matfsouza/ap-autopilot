import {
  advanceInvoice,
  approvals,
  checkResults,
  invoices,
  suppliers,
  tenants,
  users,
  withTenant,
  type Tx,
} from "@ap/db";
import {
  approvalsNeeded,
  canApprove,
  centavos,
  isFullyApproved,
  requiredApprover,
  type InvoiceForApproval,
} from "@ap/domain";
import { ApplicationFailure } from "@temporalio/activity";
import { and, eq, inArray } from "drizzle-orm";
import { policyFor, policyForUser } from "../policy.js";
import type { ApprovalCommand, ApprovalOutcome, InvoiceLifecycleInput } from "../shared.js";
import type { ActivityDeps } from "./context.js";

const ROLES_AT_OR_ABOVE = {
  analyst: ["analyst", "manager", "director"],
  manager: ["manager", "director"],
  director: ["director"],
} as const;

export async function loadApprovalState(tx: Tx, invoiceId: string, tenantId: string) {
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
  const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!invoice || !tenant)
    throw ApplicationFailure.nonRetryable("invoice or tenant not found", "NotFound");
  const rows = await tx
    .select({ userId: approvals.userId, action: approvals.action, role: users.role })
    .from(approvals)
    .innerJoin(users, eq(users.id, approvals.userId))
    .where(eq(approvals.invoiceId, invoiceId));
  const [supplier] = invoice.supplierId
    ? await tx
        .select({ changedBy: suppliers.bankDetailsChangedBy })
        .from(suppliers)
        .where(eq(suppliers.id, invoice.supplierId))
    : [];
  const forApproval: InvoiceForApproval = {
    amount: centavos(invoice.totalCentavos),
    registeredBy: invoice.uploadedBy ?? "",
    ...(supplier?.changedBy ? { bankDetailsChangedBy: supplier.changedBy } : {}),
    approvals: rows
      .filter((r) => r.action === "approve")
      .map((r) => ({ userId: r.userId, role: r.role })),
  };
  return {
    invoice,
    policy: policyFor(tenant),
    forApproval,
    rejected: rows.some((r) => r.action === "reject"),
  };
}

async function notify(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  kind: "request" | "reminder" | "escalation",
) {
  const request = await withTenant(deps.db, input.tenantId, async (tx) => {
    const { invoice, policy } = await loadApprovalState(tx, input.invoiceId, input.tenantId);
    const role =
      kind === "escalation"
        ? "director"
        : requiredApprover(centavos(invoice.totalCentavos), policy);
    const approvers = await tx
      .select({ slack: users.slackUserId })
      .from(users)
      .where(inArray(users.role, [...ROLES_AT_OR_ABOVE[role ?? "director"]]));
    const failed = await tx
      .select({ reason: checkResults.reason })
      .from(checkResults)
      .where(and(eq(checkResults.invoiceId, invoice.id), eq(checkResults.passed, false)));
    return {
      tenantId: input.tenantId,
      invoiceId: invoice.id,
      supplierName: invoice.supplierName,
      number: invoice.number,
      totalCentavos: invoice.totalCentavos,
      dueDate: invoice.dueDate,
      reasons: failed.map((f) => f.reason),
      requiredRole: role,
      approverSlackIds: approvers.flatMap((a) => (a.slack ? [a.slack] : [])),
      link: `${deps.webOrigin}/invoices/${invoice.id}`,
      kind,
    };
  });
  await deps.notifier.approvalNeeded(request);
}

export const requestApproval = (deps: ActivityDeps, input: InvoiceLifecycleInput) =>
  notify(deps, input, "request");
export const remindApprovers = (
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  kind: "reminder" | "escalation",
) => notify(deps, input, kind);

/**
 * The API checks the same rules before it asks, but the workflow is the one
 * place approvals are serialised, so this is where they are enforced.
 */
export async function recordApproval(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  command: ApprovalCommand,
): Promise<ApprovalOutcome> {
  const now = deps.now();
  return withTenant(deps.db, input.tenantId, async (tx) => {
    const { forApproval, policy, rejected } = await loadApprovalState(
      tx,
      input.invoiceId,
      input.tenantId,
    );
    if (rejected) return { result: "rejected" };
    const [user] = await tx.select().from(users).where(eq(users.id, command.userId));
    if (!user) return { result: "denied", reason: "unknown_user" };

    const userPolicy = policyForUser(policy, user.role, user.approvalLimitCentavos);
    const verdict = canApprove({ userId: user.id, role: user.role }, forApproval, userPolicy);
    if (!verdict.allowed && verdict.reason !== "above_limit")
      return { result: "denied", reason: verdict.reason };
    // Rejecting is open to anyone allowed to look at it, except the person who registered it.
    if (command.action === "approve" && !verdict.allowed)
      return { result: "denied", reason: verdict.reason };

    await tx
      .insert(approvals)
      .values({
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        userId: user.id,
        action: command.action,
        comment: command.comment,
        createdAt: now,
      })
      .onConflictDoNothing();

    const step = {
      tenantId: input.tenantId,
      invoiceId: input.invoiceId,
      actor: `user:${user.id}`,
      at: now,
    };
    if (command.action === "reject") {
      await advanceInvoice(
        tx,
        { ...step, summary: `Rejected by ${user.role}`, data: { comment: command.comment } },
        ["rejected"],
      );
      return { result: "rejected" };
    }
    const after: InvoiceForApproval = {
      ...forApproval,
      approvals: [...forApproval.approvals, { userId: user.id, role: user.role }],
    };
    if (!isFullyApproved(after, policy)) {
      return { result: "waiting_second_approval" };
    }
    const needed = approvalsNeeded(forApproval.amount, policy);
    await advanceInvoice(
      tx,
      {
        ...step,
        summary: needed > 1 ? "Approved by two people" : `Approved by ${user.role}`,
        data: { comment: command.comment },
      },
      ["approved"],
    );
    return { result: "approved" };
  });
}
