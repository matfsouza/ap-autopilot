import { MemoryBlobStore } from "@ap/blobs";
import type { Database } from "@ap/db";
import { ConsoleNotifier, createActivities, FakePaymentProvider } from "@ap/workflows";
import {
  RecordingWorkflowGateway,
  type ApprovalCommand,
  type ApprovalOutcome,
} from "../workflows/gateway.js";

/** Runs the real approval activity in-process so route tests see real status changes. */
export class InProcessWorkflows extends RecordingWorkflowGateway {
  private readonly activities;
  private readonly tenantOf = new Map<string, { tenantId: string; invoiceId: string }>();

  constructor(db: Database, now: () => Date) {
    super();
    this.activities = createActivities({
      db,
      blobs: new MemoryBlobStore(),
      extractor: { extract: () => Promise.reject(new Error("not used")) },
      notifier: new ConsoleNotifier(),
      payments: new FakePaymentProvider({ now }),
      now,
      webOrigin: "http://localhost:3000",
    });
  }

  register(workflowId: string, tenantId: string, invoiceId: string) {
    this.tenantOf.set(workflowId, { tenantId, invoiceId });
  }

  override async decide(workflowId: string, command: ApprovalCommand): Promise<ApprovalOutcome> {
    await super.decide(workflowId, command);
    const input = this.tenantOf.get(workflowId);
    if (!input) throw new Error(`unknown workflow ${workflowId}`);
    return this.activities.recordApproval(input, command);
  }
}
