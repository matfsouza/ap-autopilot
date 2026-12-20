export const CHECK_CODES = [
  "nfe_signature_invalid",
  "chave_acesso_invalid",
  "cnpj_invalid",
  "duplicate",
  "po_missing",
  "amount_mismatch",
  "quantity_mismatch",
  "boleto_invalid",
  "boleto_beneficiary_mismatch",
  "boleto_amount_mismatch",
  "pix_key_not_owned",
  "bank_details_changed",
  "new_supplier",
  "low_confidence_field",
  "due_date_past",
] as const;

export type CheckCode = (typeof CHECK_CODES)[number];
export type CheckSeverity = "info" | "review" | "block";

export interface CheckResult {
  readonly code: CheckCode;
  readonly passed: boolean;
  readonly severity: CheckSeverity;
  readonly reason: string;
}

export function passed(code: CheckCode, reason: string): CheckResult {
  return { code, passed: true, severity: "info", reason };
}

export function failed(code: CheckCode, severity: "review" | "block", reason: string): CheckResult {
  return { code, passed: false, severity, reason };
}
