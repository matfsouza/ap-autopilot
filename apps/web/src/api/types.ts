import type { components, paths } from "./schema.gen";

/*
  Types the API already publishes come from openapi.json (npm run gen:api).
  The rest mirror the contract note until their routes land; keep the names
  identical so each switch is a one-line change.
*/

type Schemas = components["schemas"];

export type Me = Schemas["Me"];
export type Role = Me["role"];
export type LoginRequest =
  paths["/api/v1/auth/login"]["post"]["requestBody"]["content"]["application/json"];

export type InvoiceStatus = Schemas["InvoiceStatus"];
export type InvoiceSummary = Schemas["InvoiceSummary"];
export type InvoiceDetail = Schemas["InvoiceDetail"];
export type ExtractedField = InvoiceDetail["fields"][number];
export type FieldSource = ExtractedField["source"];
export type LineItem = InvoiceDetail["items"][number];
export type Check = InvoiceDetail["checks"][number];
export type CheckSeverity = Check["severity"];
export type Decision = NonNullable<InvoiceDetail["decision"]>;
export type Approval = InvoiceDetail["approvals"][number];
export type Payment = NonNullable<InvoiceDetail["payment"]>;
export type TimelineEntry = InvoiceDetail["timeline"][number];
export type UploadAccepted = Schemas["UploadAccepted"];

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

export type ProblemDetails = Schemas["Problem"];
