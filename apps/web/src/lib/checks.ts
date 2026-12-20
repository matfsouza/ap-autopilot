export const CHECK_LABEL: Record<string, string> = {
  cnpj_valid: "CNPJ válido e ativo",
  supplier_known: "Fornecedor conhecido",
  duplicate: "Duplicidade",
  three_way_match: "Pedido × nota × recebimento",
  boleto_beneficiary: "Beneficiário do boleto",
  linha_digitavel: "Linha digitável",
  bank_details_changed: "Dados bancários",
  low_confidence: "Confiança da leitura",
  approval_limit: "Limite de aprovação automática",
};

export function checkLabel(code: string): string {
  return CHECK_LABEL[code] ?? code.replaceAll("_", " ");
}

/** How a failed check reads in a list: the problem, not the rule. */
export const FLAG_LABEL: Record<string, string> = {
  supplier_known: "Fornecedor novo",
  duplicate: "Possível duplicidade",
  three_way_match: "Diverge do pedido",
  boleto_beneficiary: "Boleto de terceiro",
  linha_digitavel: "Linha digitável inválida",
  bank_details_changed: "Conta bancária alterada",
  low_confidence: "Leitura incerta",
  cnpj_valid: "CNPJ irregular",
};

export function flagLabel(code: string): string {
  return FLAG_LABEL[code] ?? checkLabel(code);
}
