export const INVOICE_STATUSES = [
  "received",
  "extracted",
  "needs_review",
  "validated",
  "blocked",
  "auto_approved",
  "pending_approval",
  "approved",
  "rejected",
  "scheduled",
  "payment_failed",
  "paid",
  "reconciled",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const TRANSITIONS: Readonly<Record<InvoiceStatus, readonly InvoiceStatus[]>> = {
  received: ["extracted"],
  extracted: ["needs_review", "validated"],
  needs_review: ["extracted"],
  validated: ["blocked", "auto_approved", "pending_approval"],
  blocked: [],
  auto_approved: ["scheduled"],
  pending_approval: ["approved", "rejected"],
  approved: ["scheduled"],
  rejected: [],
  scheduled: ["paid", "payment_failed"],
  payment_failed: ["scheduled"],
  paid: ["reconciled"],
  reconciled: [],
};

export class InvalidTransitionError extends Error {
  override name = "InvalidTransitionError";

  constructor(
    readonly from: InvoiceStatus,
    readonly to: InvoiceStatus,
  ) {
    super(`Invoice cannot go from "${from}" to "${to}"`);
  }
}

export function isInvoiceStatus(value: unknown): value is InvoiceStatus {
  return typeof value === "string" && (INVOICE_STATUSES as readonly string[]).includes(value);
}

export function nextStatuses(from: InvoiceStatus): readonly InvoiceStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: InvoiceStatus, to: InvoiceStatus): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

export function isTerminal(status: InvoiceStatus): boolean {
  return TRANSITIONS[status].length === 0;
}
