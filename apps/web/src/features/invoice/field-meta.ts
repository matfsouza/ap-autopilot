import type { ExtractedField } from "@/api/types";
import { cnpj, date, money } from "@/lib/format";

export const FIELD_LABEL: Record<string, string> = {
  supplierName: "Fornecedor",
  supplierCnpj: "CNPJ",
  number: "Número",
  series: "Série",
  issueDate: "Emissão",
  dueDate: "Vencimento",
  totalCentavos: "Valor total",
  linhaDigitavel: "Linha digitável",
  purchaseOrder: "Pedido de compra",
  chaveAcesso: "Chave de acesso",
  recipientCnpj: "CNPJ do destinatário",
  installments: "Duplicatas",
  paymentMethod: "Forma de pagamento",
};

/** "3526…" in groups of four, the way a DANFE prints the chave. */
export function chaveGroups(value: string): string {
  return value.replace(/(.{4})(?=.)/g, "$1 ");
}

export const EDITABLE = new Set(["dueDate", "number", "series", "purchaseOrder"]);

export function fieldLabel(name: string): string {
  return FIELD_LABEL[name] ?? name;
}

export function displayValue(field: Pick<ExtractedField, "name" | "value">): string {
  const { name, value } = field;
  if (value === null || value === undefined || value === "") return "—";
  if (name === "totalCentavos" && typeof value === "number") return money(value);
  if ((name === "supplierCnpj" || name === "recipientCnpj") && typeof value === "string")
    return cnpj(value);
  if (name === "chaveAcesso" && typeof value === "string") return chaveGroups(value);
  if ((name === "dueDate" || name === "issueDate") && typeof value === "string") return date(value);
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : JSON.stringify(value);
}

export const SOURCE_LABEL = { xml: "XML", llm: "IA", human: "Pessoa" } as const;
