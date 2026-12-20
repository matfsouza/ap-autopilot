import { invoices, users, withTenant, type Database, type InvoiceStatus } from "@ap/db";
import { canApprove, type ApprovalDenial } from "@ap/domain";
import { loadApprovalState, policyForUser } from "@ap/workflows";
import { ApprovalRejectedByWorkflow } from "@ap/workflows/client";
import { eq } from "drizzle-orm";
import { conflict, forbidden, notFound } from "../problem.js";
import type { InvoiceWorkflowGateway } from "../workflows/gateway.js";

const DENIALS: Record<ApprovalDenial | "unknown_user", string> = {
  registered_by_approver: "You registered this invoice, so someone else has to approve it",
  changed_bank_details:
    "You changed this supplier's bank details, so someone else has to approve it",
  already_approved: "You already approved this invoice",
  above_limit: "This amount is above your approval limit",
  already_complete: "This invoice already has all the approvals it needs",
  unknown_user: "Your user was not found",
};

export interface DecisionRequest {
  tenantId: string;
  userId: string;
  invoiceId: string;
  action: "approve" | "reject";
  comment: string | null;
}

export interface DecisionResult {
  id: string;
  status: InvoiceStatus;
  outcome: "approved" | "rejected" | "waiting_second_approval";
}

export class ApprovalService {
  constructor(
    private readonly db: Database,
    private readonly workflows: InvoiceWorkflowGateway,
  ) {}

  /**
   * Checks the rules here to give a precise answer, then lets the workflow
   * decide, because it is the only place approvals are serialised.
   */
  async decide(req: DecisionRequest): Promise<DecisionResult> {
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
    if (pre.invoice.status !== "pending_approval") {
      throw conflict(
        `Invoice is ${pre.invoice.status.replaceAll("_", " ")}, not waiting for approval`,
      );
    }
    if (!pre.user) throw forbidden(DENIALS.unknown_user);

    const verdict = canApprove(
      { userId: pre.user.id, role: pre.user.role },
      pre.forApproval,
      policyForUser(pre.policy, pre.user.role, pre.user.approvalLimitCentavos),
    );
    // Anyone who may look at it can reject, whatever the amount; approving needs the limit.
    if (!verdict.allowed && (req.action === "approve" || verdict.reason !== "above_limit")) {
      throw forbidden(DENIALS[verdict.reason]);
    }

    let outcome;
    try {
      outcome = await this.workflows.decide(pre.invoice.workflowId, {
        action: req.action,
        userId: req.userId,
        comment: req.comment,
      });
    } catch (error) {
      if (error instanceof ApprovalRejectedByWorkflow) throw conflict(error.message);
      throw error;
    }
    if (outcome.result === "denied") {
      throw forbidden(DENIALS[outcome.reason as ApprovalDenial] ?? "Approval was refused");
    }

    const [after] = await withTenant(this.db, req.tenantId, (tx) =>
      tx.select({ status: invoices.status }).from(invoices).where(eq(invoices.id, req.invoiceId)),
    );
    return {
      id: req.invoiceId,
      status: after?.status ?? pre.invoice.status,
      outcome: outcome.result,
    };
  }
}
