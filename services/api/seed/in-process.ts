import type { LifecycleActivities } from "@ap/workflows";
import type { ApprovalCommand, ApprovalOutcome, StartLifecycle } from "@ap/workflows/client";
import type { InvoiceWorkflowGateway } from "../src/workflows/gateway.js";

/**
 * Walks the same activities as the invoiceLifecycle workflow, in process and
 * without timers, so past invoices are produced by the real extraction,
 * checks, approval rules and payment code rather than hand-written rows.
 */
export class InProcessLifecycle implements InvoiceWorkflowGateway {
  readonly #inputs = new Map<string, { tenantId: string; invoiceId: string }>();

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

  async ping(): Promise<void> {}

  async #pay(input: { tenantId: string; invoiceId: string }) {
    const payment = await this.acts.schedulePayment(input);
    if (payment.waitMs === 0) await this.acts.executePayment(input, payment.paymentId);
  }

  #input(workflowId: string) {
    const input = this.#inputs.get(workflowId);
    if (!input) throw new Error(`no in-process lifecycle for ${workflowId}`);
    return input;
  }
}
