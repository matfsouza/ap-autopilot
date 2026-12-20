import type { ApprovalPolicy } from "./approval.js";
import type { CheckCode, CheckResult } from "./check-result.js";
import type { InvoiceStatus } from "./invoice.js";
import type { Centavos } from "./money.js";

export type Decision = "block" | "needs_review" | "auto_approve" | "pending_approval";

// Problems a person fixes by correcting the extracted data, not by approving.
const EXTRACTION_CODES: ReadonlySet<CheckCode> = new Set(["low_confidence_field", "cnpj_invalid"]);

export function decide(
  checks: readonly CheckResult[],
  amount: Centavos,
  policy: Pick<ApprovalPolicy, "autoApproveLimit">,
): Decision {
  const failures = checks.filter((check) => !check.passed);
  if (failures.some((check) => check.severity === "block")) return "block";
  if (failures.some((check) => EXTRACTION_CODES.has(check.code))) return "needs_review";
  if (failures.some((check) => check.severity === "review")) return "pending_approval";
  return amount <= policy.autoApproveLimit ? "auto_approve" : "pending_approval";
}

/** Status path from `extracted` that the workflow walks for each decision. */
export function statusPathFor(decision: Decision): readonly InvoiceStatus[] {
  switch (decision) {
    case "needs_review":
      return ["needs_review"];
    case "block":
      return ["validated", "blocked"];
    case "auto_approve":
      return ["validated", "auto_approved"];
    case "pending_approval":
      return ["validated", "pending_approval"];
  }
}
