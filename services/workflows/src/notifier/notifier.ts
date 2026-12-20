export interface ApprovalRequest {
  tenantId: string;
  invoiceId: string;
  supplierName: string;
  number: string;
  totalCentavos: number;
  dueDate: string | null;
  reasons: string[];
  requiredRole: "analyst" | "manager" | "director" | null;
  approverSlackIds: string[];
  link: string;
  kind: "request" | "reminder" | "escalation";
}

export interface Notifier {
  approvalNeeded(request: ApprovalRequest): Promise<void>;
}

/** Used when Slack is not configured: logs ids only, never names. */
export class ConsoleNotifier implements Notifier {
  readonly sent: ApprovalRequest[] = [];

  constructor(
    private readonly log: (msg: string, data: Record<string, unknown>) => void = () => undefined,
  ) {}

  async approvalNeeded(request: ApprovalRequest): Promise<void> {
    this.sent.push(request);
    this.log(`approval ${request.kind}`, {
      invoiceId: request.invoiceId,
      requiredRole: request.requiredRole,
      reasons: request.reasons.length,
    });
  }
}
