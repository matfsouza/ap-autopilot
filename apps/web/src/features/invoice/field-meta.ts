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
};

export const EDITABLE = new Set(["dueDate", "number", "series", "purchaseOrder"]);

export function fieldLabel(name: string): string {
  return FIELD_LABEL[name] ?? name;
}

export function displayValue(field: Pick<ExtractedField, "name" | "value">): string {
  const { name, value } = field;
  if (value === null || value === undefined || value === "") return "—";
  if (name === "totalCentavos" && typeof value === "number") return money(value);
  if (name === "supplierCnpj" && typeof value === "string") return cnpj(value);
  if ((name === "dueDate" || name === "issueDate") && typeof value === "string") return date(value);
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : JSON.stringify(value);
}

export const SOURCE_LABEL = { xml: "XML", llm: "IA", human: "Pessoa" } as const;
