import {
  Client,
  Connection,
  WorkflowExecutionAlreadyStartedError,
  WorkflowUpdateFailedError,
} from "@temporalio/client";
import { ApplicationFailure, WorkflowNotFoundError } from "@temporalio/common";
import {
  decideApproval,
  fieldsCorrected,
  paymentReconciled,
  paymentUpdated,
  retryFailedPayment,
  TASK_QUEUE,
  type ApprovalCommand,
  type ApprovalOutcome,
  type RetryOutcome,
} from "./shared.js";

export * from "./shared.js";

export interface StartLifecycle {
  workflowId: string;
  tenantId: string;
  invoiceId: string;
}

export class ApprovalRejectedByWorkflow extends Error {
  override name = "ApprovalRejectedByWorkflow";
  constructor(
    message: string,
    readonly type: string | undefined,
  ) {
    super(message);
  }
}

/** The API's view of Temporal: start, signal and update invoice workflows. */
export class TemporalInvoiceGateway {
  constructor(
    private readonly client: Client,
    private readonly taskQueue = TASK_QUEUE,
  ) {}

  static async connect(
    address: string,
    namespace: string,
    taskQueue = TASK_QUEUE,
  ): Promise<TemporalInvoiceGateway> {
    const connection = await Connection.connect({ address });
    return new TemporalInvoiceGateway(new Client({ connection, namespace }), taskQueue);
  }

  async start({ workflowId, tenantId, invoiceId }: StartLifecycle): Promise<void> {
    try {
      await this.client.workflow.start("invoiceLifecycle", {
        workflowId,
        taskQueue: this.taskQueue,
        args: [{ tenantId, invoiceId }],
        workflowIdConflictPolicy: "USE_EXISTING",
        workflowIdReusePolicy: "REJECT_DUPLICATE",
      });
    } catch (error) {
      // A finished workflow with this id means the invoice was already handled.
      if (!(error instanceof WorkflowExecutionAlreadyStartedError)) throw error;
    }
  }

  async correct(workflowId: string, signal: { userId: string }): Promise<void> {
    await this.client.workflow
      .getHandle(workflowId)
      .signal(fieldsCorrected, { userId: signal.userId });
  }

  async decide(workflowId: string, command: ApprovalCommand): Promise<ApprovalOutcome> {
    return this.#update(() =>
      this.client.workflow.getHandle(workflowId).executeUpdate(decideApproval, { args: [command] }),
    );
  }

  async retryPayment(workflowId: string, userId: string): Promise<RetryOutcome> {
    return this.#update(() =>
      this.client.workflow
        .getHandle(workflowId)
        .executeUpdate(retryFailedPayment, { args: [{ userId }] }),
    );
  }

  /** A finished workflow has nothing left to settle, so a late event for it is dropped. */
  async paymentUpdated(workflowId: string, eventId: string): Promise<void> {
    try {
      await this.client.workflow.getHandle(workflowId).signal(paymentUpdated, { eventId });
    } catch (error) {
      if (!(error instanceof WorkflowNotFoundError)) throw error;
    }
  }

  async #update<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof WorkflowUpdateFailedError) {
        const cause = error.cause;
        throw new ApprovalRejectedByWorkflow(
          cause?.message ?? error.message,
          cause instanceof ApplicationFailure ? (cause.type ?? undefined) : undefined,
        );
      }
      throw error;
    }
  }

  async reconciled(workflowId: string, bankTransactionId: string): Promise<void> {
    await this.client.workflow
      .getHandle(workflowId)
      .signal(paymentReconciled, { bankTransactionId });
  }

  async ping(): Promise<void> {
    await this.client.connection.workflowService.getSystemInfo({});
  }

  async close(): Promise<void> {
    await this.client.connection.close();
  }
}
