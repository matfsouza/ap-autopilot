import { centavos, type Centavos } from "./money.js";

export const APPROVER_ROLES = ["analyst", "manager", "director"] as const;
export type ApproverRole = (typeof APPROVER_ROLES)[number];

export interface ApprovalPolicy {
  /** Invoices up to this amount with clean checks skip human approval. */
  readonly autoApproveLimit: Centavos;
  /** Highest amount each role may approve. null means no limit. */
  readonly limits: Readonly<Record<ApproverRole, Centavos | null>>;
  /** Above this amount two different people must approve. */
  readonly dualApprovalAbove?: Centavos;
}

export interface Approver {
  readonly userId: string;
  readonly role: ApproverRole;
}

export interface InvoiceForApproval {
  readonly amount: Centavos;
  readonly registeredBy: string;
  /** Who last changed the supplier's bank details, if that happened for this invoice. */
  readonly bankDetailsChangedBy?: string;
  readonly approvals: readonly Approver[];
}

export type ApprovalDenial =
  | "registered_by_approver"
  | "changed_bank_details"
  | "already_approved"
  | "above_limit"
  | "already_complete";

export type ApprovalDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: ApprovalDenial };

export class ApprovalPolicyError extends Error {
  override name = "ApprovalPolicyError";
}

function limitOf(role: ApproverRole, policy: ApprovalPolicy): number {
  return policy.limits[role] ?? Number.POSITIVE_INFINITY;
}

export function defineApprovalPolicy(policy: ApprovalPolicy): ApprovalPolicy {
  centavos(policy.autoApproveLimit);
  for (let i = 1; i < APPROVER_ROLES.length; i++) {
    const lower = APPROVER_ROLES[i - 1] as ApproverRole;
    const higher = APPROVER_ROLES[i] as ApproverRole;
    if (limitOf(higher, policy) < limitOf(lower, policy)) {
      throw new ApprovalPolicyError(`The ${higher} limit is below the ${lower} limit`);
    }
  }
  if (policy.limits.director !== null && policy.limits.director < policy.autoApproveLimit) {
    throw new ApprovalPolicyError("Nobody could approve what auto-approval lets through");
  }
  return policy;
}

/** Lowest role allowed to approve the amount, or null when it is above every limit. */
export function requiredApprover(amount: Centavos, policy: ApprovalPolicy): ApproverRole | null {
  return APPROVER_ROLES.find((role) => amount <= limitOf(role, policy)) ?? null;
}

export function approvalsNeeded(amount: Centavos, policy: ApprovalPolicy): number {
  return policy.dualApprovalAbove !== undefined && amount > policy.dualApprovalAbove ? 2 : 1;
}

function conflicted(userId: string, invoice: InvoiceForApproval): boolean {
  return userId === invoice.registeredBy || userId === invoice.bankDetailsChangedBy;
}

function counted(invoice: InvoiceForApproval, policy: ApprovalPolicy): Approver[] {
  const seen = new Set<string>();
  return invoice.approvals.filter((approval) => {
    if (seen.has(approval.userId) || conflicted(approval.userId, invoice)) return false;
    if (invoice.amount > limitOf(approval.role, policy)) return false;
    seen.add(approval.userId);
    return true;
  });
}

export function isFullyApproved(invoice: InvoiceForApproval, policy: ApprovalPolicy): boolean {
  return counted(invoice, policy).length >= approvalsNeeded(invoice.amount, policy);
}

/**
 * Segregation of duties first, then alçada. The person who registered the invoice, or who
 * changed the supplier's bank account, never approves it, whatever their role.
 */
export function canApprove(
  user: Approver,
  invoice: InvoiceForApproval,
  policy: ApprovalPolicy,
): ApprovalDecision {
  if (user.userId === invoice.registeredBy) {
    return { allowed: false, reason: "registered_by_approver" };
  }
  if (invoice.bankDetailsChangedBy !== undefined && user.userId === invoice.bankDetailsChangedBy) {
    return { allowed: false, reason: "changed_bank_details" };
  }
  if (invoice.approvals.some((approval) => approval.userId === user.userId)) {
    return { allowed: false, reason: "already_approved" };
  }
  if (isFullyApproved(invoice, policy)) {
    return { allowed: false, reason: "already_complete" };
  }
  if (invoice.amount > limitOf(user.role, policy)) {
    return { allowed: false, reason: "above_limit" };
  }
  return { allowed: true };
}

/**
 * Sending a failed payment again moves money the way an approval does, so the same people
 * are kept out: whoever registered the invoice or changed where the supplier gets paid, and
 * anyone whose limit is below the amount.
 */
export function canRetryPayment(
  user: Approver,
  invoice: InvoiceForApproval,
  policy: ApprovalPolicy,
): ApprovalDecision {
  if (user.userId === invoice.registeredBy) {
    return { allowed: false, reason: "registered_by_approver" };
  }
  if (invoice.bankDetailsChangedBy !== undefined && user.userId === invoice.bankDetailsChangedBy) {
    return { allowed: false, reason: "changed_bank_details" };
  }
  if (invoice.amount > limitOf(user.role, policy)) {
    return { allowed: false, reason: "above_limit" };
  }
  return { allowed: true };
}
