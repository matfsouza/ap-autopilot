import { CHECK_CODES, type CheckCode } from "@ap/domain/check-result";

/** What each check verifies, as shown in the checks panel. */
export const CHECK_LABEL: Record<CheckCode, string> = {
  nfe_signature_invalid: "Assinatura da NF-e",
  chave_acesso_invalid: "Chave de acesso",
  cnpj_invalid: "CNPJ do emitente",
  duplicate: "Duplicidade",
  po_missing: "Pedido de compra",
  amount_mismatch: "Valor × pedido",
  quantity_mismatch: "Quantidade × recebimento",
  boleto_invalid: "Linha digitável",
  boleto_beneficiary_mismatch: "Beneficiário do boleto",
  boleto_amount_mismatch: "Valor do boleto",
  pix_key_not_owned: "Titular da chave Pix",
  bank_details_changed: "Dados bancários",
  new_supplier: "Fornecedor conhecido",
  low_confidence_field: "Confiança da leitura",
  due_date_past: "Vencimento",
};

/** How a failed check reads in a list: the problem, not the rule. */
export const FLAG_LABEL: Record<CheckCode, string> = {
  nfe_signature_invalid: "Assinatura da NF-e inválida",
  chave_acesso_invalid: "Chave de acesso inválida",
  cnpj_invalid: "CNPJ inválido",
  duplicate: "Possível duplicidade",
  po_missing: "Sem pedido de compra",
  amount_mismatch: "Diverge do pedido",
  quantity_mismatch: "Quantidade diverge do recebimento",
  boleto_invalid: "Linha digitável inválida",
  boleto_beneficiary_mismatch: "Boleto de terceiro",
  boleto_amount_mismatch: "Valor do boleto diverge",
  pix_key_not_owned: "Chave Pix de terceiro",
  bank_details_changed: "Conta bancária alterada",
  new_supplier: "Fornecedor novo",
  low_confidence_field: "Leitura incerta",
  due_date_past: "Vencimento já passou",
};

const KNOWN: ReadonlySet<string> = new Set(CHECK_CODES);

export function isCheckCode(code: string): code is CheckCode {
  return KNOWN.has(code);
}

// The API may ship a check before the dashboard knows it; show something legible.
function humanize(code: string): string {
  const words = code.replaceAll(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Checagem";
}

export function checkLabel(code: string): string {
  return isCheckCode(code) ? CHECK_LABEL[code] : humanize(code);
}

export function flagLabel(code: string): string {
  return isCheckCode(code) ? FLAG_LABEL[code] : humanize(code);
}
