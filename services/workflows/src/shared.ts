import { defineQuery, defineSignal, defineUpdate } from "@temporalio/workflow";

export const TASK_QUEUE = "invoices";

export interface InvoiceLifecycleInput {
  tenantId: string;
  invoiceId: string;
}

export interface ApprovalCommand {
  action: "approve" | "reject";
  userId: string;
  comment: string | null;
}

export type ApprovalOutcome =
  | { result: "approved" | "rejected" | "waiting_second_approval" }
  | { result: "denied"; reason: string };

export type Stage =
  | "extracting"
  | "validating"
  | "needs_review"
  | "awaiting_approval"
  | "scheduled"
  | "paid"
  | "done";

export interface LifecycleState {
  stage: Stage;
  remindersSent: number;
  escalated: boolean;
}

/** Sent by the API after a person corrects extracted fields. */
export const fieldsCorrected = defineSignal<[{ userId: string }]>("fieldsCorrected");
/** Approve or reject. An update, so the caller learns the outcome synchronously. */
export const decideApproval = defineUpdate<ApprovalOutcome, [ApprovalCommand]>("decideApproval");
/** Sent once a bank statement line was matched to this invoice's payment. */
export const paymentReconciled = defineSignal<[{ bankTransactionId: string }]>("paymentReconciled");
export const lifecycleState = defineQuery<LifecycleState>("lifecycleState");

export const REMINDER_AFTER = "24 hours";
export const ESCALATE_AFTER = "24 hours";
