import type { Decision } from "@ap/domain";
import type {
  ApprovalCommand,
  ApprovalOutcome,
  InvoiceLifecycleInput,
  RetryOutcome,
} from "../shared.js";

export interface ExtractResult {
  source: "nfe_xml" | "llm";
  failed: boolean;
}

export interface ScheduleResult {
  paymentId: string;
  scheduledFor: string;
  /** Milliseconds from now until the payment date; 0 when it is due today or earlier. */
  waitMs: number;
}

export interface PaymentProgress {
  status: "processing" | "paid" | "failed";
  /** How long to wait for a webhook before asking the provider. */
  pollAfterMs: number;
}

/** The activity surface the workflow sees. Implemented in ./index.ts. */
export interface LifecycleActivities {
  extract(input: InvoiceLifecycleInput): Promise<ExtractResult>;
  validate(input: InvoiceLifecycleInput): Promise<Decision>;
  reopenAfterCorrection(input: InvoiceLifecycleInput, userId: string): Promise<void>;
  requestApproval(input: InvoiceLifecycleInput): Promise<void>;
  remindApprovers(input: InvoiceLifecycleInput, kind: "reminder" | "escalation"): Promise<void>;
  recordApproval(input: InvoiceLifecycleInput, command: ApprovalCommand): Promise<ApprovalOutcome>;
  schedulePayment(input: InvoiceLifecycleInput): Promise<ScheduleResult>;
  submitPayment(input: InvoiceLifecycleInput, paymentId: string): Promise<PaymentProgress>;
  checkPayment(input: InvoiceLifecycleInput, paymentId: string): Promise<PaymentProgress>;
  retryPayment(
    input: InvoiceLifecycleInput,
    paymentId: string,
    userId: string,
  ): Promise<RetryOutcome>;
  markReconciled(input: InvoiceLifecycleInput, bankTransactionId: string): Promise<void>;
}
