import type {
  ApprovalCommand,
  ApprovalOutcome,
  RetryOutcome,
  StartLifecycle,
} from "@ap/workflows/client";

export type { ApprovalCommand, ApprovalOutcome, RetryOutcome, StartLifecycle };

/** What the API needs from Temporal. Production uses TemporalInvoiceGateway. */
export interface InvoiceWorkflowGateway {
  start(input: StartLifecycle): Promise<void>;
  correct(workflowId: string, signal: { userId: string }): Promise<void>;
  decide(workflowId: string, command: ApprovalCommand): Promise<ApprovalOutcome>;
  reconciled(workflowId: string, bankTransactionId: string): Promise<void>;
  paymentUpdated(workflowId: string, eventId: string): Promise<void>;
  retryPayment(workflowId: string, userId: string): Promise<RetryOutcome>;
  ping(): Promise<void>;
}

/** In-memory stand-in for tests: records calls and answers decisions from a script. */
export class RecordingWorkflowGateway implements InvoiceWorkflowGateway {
  readonly started: StartLifecycle[] = [];
  readonly corrections: { workflowId: string; userId: string }[] = [];
  readonly decisions: { workflowId: string; command: ApprovalCommand }[] = [];
  readonly reconciliations: { workflowId: string; bankTransactionId: string }[] = [];
  readonly paymentUpdates: { workflowId: string; eventId: string }[] = [];
  readonly retries: { workflowId: string; userId: string }[] = [];
  nextOutcome: ApprovalOutcome | Error | null = null;
  nextRetry: RetryOutcome | Error | null = null;
  /** Makes the next signal fail, to see that a webhook is not acknowledged before it is delivered. */
  failNextSignal: Error | null = null;

  async start(input: StartLifecycle): Promise<void> {
    if (!this.started.some((s) => s.workflowId === input.workflowId)) this.started.push(input);
  }

  async correct(workflowId: string, signal: { userId: string }): Promise<void> {
    this.corrections.push({ workflowId, userId: signal.userId });
  }

  async decide(workflowId: string, command: ApprovalCommand): Promise<ApprovalOutcome> {
    this.decisions.push({ workflowId, command });
    if (this.nextOutcome instanceof Error) throw this.nextOutcome;
    return this.nextOutcome ?? { result: command.action === "approve" ? "approved" : "rejected" };
  }

  async reconciled(workflowId: string, bankTransactionId: string): Promise<void> {
    this.reconciliations.push({ workflowId, bankTransactionId });
  }

  async paymentUpdated(workflowId: string, eventId: string): Promise<void> {
    const failure = this.failNextSignal;
    this.failNextSignal = null;
    if (failure) throw failure;
    this.paymentUpdates.push({ workflowId, eventId });
  }

  async retryPayment(workflowId: string, userId: string): Promise<RetryOutcome> {
    this.retries.push({ workflowId, userId });
    if (this.nextRetry instanceof Error) throw this.nextRetry;
    return this.nextRetry ?? { result: "retrying" };
  }

  async ping(): Promise<void> {}
}

export const workflowIdFor = (tenantId: string, dedupeKey: string) =>
  `invoice-${tenantId}-${dedupeKey}`;
