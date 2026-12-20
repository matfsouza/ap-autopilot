export interface StartInvoiceWorkflow {
  workflowId: string;
  tenantId: string;
  invoiceId: string;
}

export interface FieldCorrectionSignal {
  field: string;
  value: unknown;
  userId: string;
}

export interface ApprovalSignal {
  action: "approve" | "reject";
  userId: string;
  comment: string | null;
}

/** What the API needs from Temporal. Tests use the in-memory version. */
export interface InvoiceWorkflowGateway {
  start(input: StartInvoiceWorkflow): Promise<void>;
  correct(workflowId: string, signal: FieldCorrectionSignal): Promise<void>;
  decide(workflowId: string, signal: ApprovalSignal): Promise<void>;
  ping(): Promise<void>;
}

export class RecordingWorkflowGateway implements InvoiceWorkflowGateway {
  readonly started: StartInvoiceWorkflow[] = [];
  readonly corrections: { workflowId: string; signal: FieldCorrectionSignal }[] = [];
  readonly decisions: { workflowId: string; signal: ApprovalSignal }[] = [];

  async start(input: StartInvoiceWorkflow): Promise<void> {
    if (!this.started.some((s) => s.workflowId === input.workflowId)) this.started.push(input);
  }

  async correct(workflowId: string, signal: FieldCorrectionSignal): Promise<void> {
    this.corrections.push({ workflowId, signal });
  }

  async decide(workflowId: string, signal: ApprovalSignal): Promise<void> {
    this.decisions.push({ workflowId, signal });
  }

  async ping(): Promise<void> {}
}

export const workflowIdFor = (tenantId: string, dedupeKey: string) =>
  `invoice-${tenantId}-${dedupeKey}`;
