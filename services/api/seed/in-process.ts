import type { LifecycleActivities } from "@ap/workflows";
import type {
  ApprovalCommand,
  ApprovalOutcome,
  RetryOutcome,
  StartLifecycle,
} from "@ap/workflows/client";
import type { InvoiceWorkflowGateway } from "../src/workflows/gateway.js";

/**
 * Walks the same activities as the invoiceLifecycle workflow, in process and
 * without timers, so past invoices are produced by the real extraction,
 * checks, approval rules and payment code rather than hand-written rows.
 */
export class InProcessLifecycle implements InvoiceWorkflowGateway {
  readonly #inputs = new Map<string, { tenantId: string; invoiceId: string }>();
  readonly #payments = new Map<string, string>();

  constructor(private readonly acts: LifecycleActivities) {}

  async start({ workflowId, tenantId, invoiceId }: StartLifecycle): Promise<void> {
    const input = { tenantId, invoiceId };
    this.#inputs.set(workflowId, input);
    await this.acts.extract(input);
    const decision = await this.acts.validate(input);
    if (decision === "auto_approve") await this.#pay(input);
  }

  async decide(workflowId: string, command: ApprovalCommand): Promise<ApprovalOutcome> {
    const input = this.#input(workflowId);
    const outcome = await this.acts.recordApproval(input, command);
    if (outcome.result === "approved") await this.#pay(input);
    return outcome;
  }

  async correct(workflowId: string, { userId }: { userId: string }): Promise<void> {
    const input = this.#input(workflowId);
    await this.acts.reopenAfterCorrection(input, userId);
    if ((await this.acts.validate(input)) === "auto_approve") await this.#pay(input);
  }

  async reconciled(workflowId: string, bankTransactionId: string): Promise<void> {
    await this.acts.markReconciled(this.#input(workflowId), bankTransactionId);
  }

  async paymentUpdated(workflowId: string): Promise<void> {
    const input = this.#input(workflowId);
    const paymentId = this.#payments.get(workflowId);
    if (paymentId) await this.acts.checkPayment(input, paymentId);
  }

  async retryPayment(workflowId: string, userId: string): Promise<RetryOutcome> {
    const input = this.#input(workflowId);
    const paymentId = this.#payments.get(workflowId);
    if (!paymentId) return { result: "denied", reason: "not_failed" };
    const outcome = await this.acts.retryPayment(input, paymentId, userId);
    if (outcome.result === "retrying") await this.#send(input, paymentId);
    return outcome;
  }

  async ping(): Promise<void> {}

  async #pay(input: { tenantId: string; invoiceId: string }) {
    const payment = await this.acts.schedulePayment(input);
    for (const [workflowId, known] of this.#inputs) {
      if (known.invoiceId === input.invoiceId) this.#payments.set(workflowId, payment.paymentId);
    }
    if (payment.waitMs > 0) return;
    await this.#send(input, payment.paymentId);
  }

  async #send(input: { tenantId: string; invoiceId: string }, paymentId: string) {
    const sent = await this.acts.submitPayment(input, paymentId);
    if (sent.status === "processing") await this.acts.checkPayment(input, paymentId);
  }

  #input(workflowId: string) {
    const input = this.#inputs.get(workflowId);
    if (!input) throw new Error(`no in-process lifecycle for ${workflowId}`);
    return input;
  }
}
