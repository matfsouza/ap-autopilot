import { invoices, users, withTenant, type Database, type InvoiceStatus } from "@ap/db";
import { canRetryPayment, type ApprovalDenial } from "@ap/domain";
import { loadApprovalState, policyForUser } from "@ap/workflows";
import { ApprovalRejectedByWorkflow } from "@ap/workflows/client";
import { eq } from "drizzle-orm";
import { conflict, forbidden, notFound } from "../problem.js";
import type { InvoiceWorkflowGateway } from "../workflows/gateway.js";

type RetryDenial = Extract<
  ApprovalDenial,
  "registered_by_approver" | "changed_bank_details" | "above_limit"
>;

const DENIALS: Record<RetryDenial | "unknown_user" | "not_failed", string> = {
  registered_by_approver: "You registered this invoice, so someone else has to send the payment",
  changed_bank_details:
    "You changed this supplier's bank details, so someone else has to send the payment",
  above_limit: "This amount is above your approval limit",
  unknown_user: "Your user was not found",
  not_failed: "This invoice has no failed payment to send again",
};

export interface RetryResult {
  id: string;
  status: InvoiceStatus;
}

export class PaymentRetryService {
  constructor(
    private readonly db: Database,
    private readonly workflows: InvoiceWorkflowGateway,
  ) {}

  /** Same shape as approvals: a precise answer here, the final word in the workflow. */
  async retry(req: { tenantId: string; userId: string; invoiceId: string }): Promise<RetryResult> {
    const pre = await withTenant(this.db, req.tenantId, async (tx) => {
      const [exists] = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.id, req.invoiceId));
      if (!exists) throw notFound("Invoice");
      const state = await loadApprovalState(tx, req.invoiceId, req.tenantId);
      const [user] = await tx.select().from(users).where(eq(users.id, req.userId));
      return { ...state, user };
    });
    if (pre.invoice.status !== "payment_failed") throw conflict(DENIALS.not_failed);
    if (!pre.user) throw forbidden(DENIALS.unknown_user);
    const verdict = canRetryPayment(
      { userId: pre.user.id, role: pre.user.role },
      pre.forApproval,
      policyForUser(pre.policy, pre.user.role, pre.user.approvalLimitCentavos),
    );
    if (!verdict.allowed) throw forbidden(DENIALS[verdict.reason as RetryDenial]);

    let outcome;
    try {
      outcome = await this.workflows.retryPayment(pre.invoice.workflowId, req.userId);
    } catch (error) {
      if (error instanceof ApprovalRejectedByWorkflow) throw conflict(error.message);
      throw error;
    }
    if (outcome.result === "denied") {
      const reason = outcome.reason as keyof typeof DENIALS;
      if (reason === "not_failed") throw conflict(DENIALS.not_failed);
      throw forbidden(DENIALS[reason] ?? "Sending the payment again was refused");
    }
    const [after] = await withTenant(this.db, req.tenantId, (tx) =>
      tx.select({ status: invoices.status }).from(invoices).where(eq(invoices.id, req.invoiceId)),
    );
    return { id: req.invoiceId, status: after?.status ?? "scheduled" };
  }
}
