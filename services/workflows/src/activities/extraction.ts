import { QUANTITY_SCALE, type JsonValue, type ParsedNfe } from "@ap/domain";

export interface ExtractedFieldValue {
  name: string;
  value: JsonValue;
  confidence: number;
  evidence: string | null;
  source: "xml" | "llm";
}

export interface ExtractedItem {
  code: string;
  description: string;
  /** Decimal units, as shown to people. */
  quantity: number;
  unitPriceCentavos: number;
  totalCentavos: number;
}

export interface Extraction {
  fields: ExtractedFieldValue[];
  items: ExtractedItem[];
  costMicroUsd: number;
}

export const FIELD = {
  supplierCnpj: "supplier_cnpj",
  supplierName: "supplier_name",
  number: "invoice_number",
  series: "series",
  issueDate: "issue_date",
  dueDate: "due_date",
  total: "total_centavos",
  linhaDigitavel: "linha_digitavel",
  beneficiaryCnpj: "beneficiary_cnpj",
  pixKey: "pix_key",
} as const;

const xml = (name: string, value: JsonValue, evidence: string): ExtractedFieldValue => ({
  name,
  value,
  confidence: 1,
  evidence,
  source: "xml",
});

/** NF-e XML is exact, so every field gets confidence 1 and the XML path as evidence. */
export function extractionFromNfe(nfe: ParsedNfe): Extraction {
  const due = nfe.installments[0]?.dueDate ?? null;
  return {
    fields: [
      xml(FIELD.supplierCnpj, nfe.issuer.cnpj ?? null, "emit/CNPJ"),
      xml(FIELD.supplierName, nfe.issuer.name, "emit/xNome"),
      xml(FIELD.number, nfe.number, "ide/nNF"),
      xml(FIELD.series, nfe.series, "ide/serie"),
      xml(FIELD.issueDate, nfe.issueDate, "ide/dhEmi"),
      xml(FIELD.dueDate, due, "cobr/dup/dVenc"),
      xml(FIELD.total, nfe.totals.invoice, "total/ICMSTot/vNF"),
    ],
    items: nfe.items.map((item) => ({
      code: item.code,
      description: item.description,
      quantity: item.quantity / QUANTITY_SCALE,
      unitPriceCentavos:
        item.quantity === 0 ? 0 : Math.round((item.total * QUANTITY_SCALE) / item.quantity),
      totalCentavos: item.total,
    })),
    costMicroUsd: 0,
  };
}

export function fieldValue(
  fields: readonly { name: string; value: unknown }[],
  name: string,
): unknown {
  return fields.find((f) => f.name === name)?.value ?? null;
}

export const asString = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
export const asInteger = (v: unknown): number | null =>
  typeof v === "number" && Number.isSafeInteger(v) ? v : null;
