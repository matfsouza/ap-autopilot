/*
  Hand-written mirror of docs/contract until services/api publishes openapi.json.
  Keep names identical to the API so the switch to generated types is a rename.
*/

export type InvoiceStatus =
  | "received"
  | "extracted"
  | "needs_review"
  | "validated"
  | "blocked"
  | "auto_approved"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "scheduled"
  | "paid"
  | "reconciled";

export type Role = "analyst" | "manager" | "director";

export interface Me {
  id: string;
  name: string;
  email: string;
  role: Role;
  approvalLimitCentavos: number;
}

export interface InvoiceSummary {
  id: string;
  status: InvoiceStatus;
  supplierName: string;
  supplierCnpj: string;
  number: string;
  totalCentavos: number;
  dueDate: string | null;
  receivedAt: string;
  flags: string[];
}

export type FieldSource = "xml" | "llm" | "human";
export type CheckSeverity = "info" | "review" | "block";
export type Decision = "block" | "needs_review" | "auto_approve" | "pending_approval";

export interface ExtractedField {
  name: string;
  value: unknown;
  confidence: number;
  evidence: string | null;
  source: FieldSource;
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPriceCentavos: number;
  totalCentavos: number;
}

export interface Check {
  code: string;
  passed: boolean;
  severity: CheckSeverity;
  reason: string;
}

export interface Approval {
  by: string;
  role: string;
  action: "approve" | "reject";
  at: string;
  comment: string | null;
}

export interface Payment {
  scheduledFor: string;
  status: "scheduled" | "paid";
  paidAt: string | null;
}

export interface TimelineEntry {
  at: string;
  type: string;
  summary: string;
}

export interface InvoiceDetail extends InvoiceSummary {
  source: "nfe_xml" | "llm";
  series: string | null;
  issueDate: string | null;
  fields: ExtractedField[];
  items: LineItem[];
  checks: Check[];
  decision: Decision | null;
  purchaseOrder: { id: string; number: string; totalCentavos: number } | null;
  approvals: Approval[];
  payment: Payment | null;
  timeline: TimelineEntry[];
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DayMetrics {
  date: string;
  received: number;
  approved: number;
  blocked: number;
}

export interface MetricsSummary {
  byStatus: Partial<Record<InvoiceStatus, number>>;
  autoApprovalRate: number;
  medianProcessingSeconds: number;
  fraudBlocked: number;
  hoursSaved: number;
  llmCostUsd: number;
  last7Days: DayMetrics[];
}

export interface InvoiceUpdatedEvent {
  id: string;
  status: InvoiceStatus;
  at: string;
}

export interface StatementLine {
  id: string;
  date: string;
  description: string;
  amountCentavos: number;
}

export interface ReconciliationMatch {
  line: StatementLine;
  invoice: InvoiceSummary;
}

export interface ReconciliationResult {
  matched: ReconciliationMatch[];
  unmatched: StatementLine[];
  ambiguous: { line: StatementLine; candidates: InvoiceSummary[] }[];
}

export interface Reconciliation {
  id: string;
  uploadedAt: string;
  fileName: string;
  matched: number;
  unmatched: number;
  ambiguous: number;
}

export interface AuditEvent {
  seq: number;
  at: string;
  actor: string;
  type: string;
  summary: string;
  hash: string;
  prevHash: string;
}

export interface AuditVerification {
  valid: boolean;
  checkedEvents: number;
  brokenAt?: number;
}

export interface UploadAccepted {
  id: string;
  status: InvoiceStatus;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
}
