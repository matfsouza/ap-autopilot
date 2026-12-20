import { centavos, invoiceDedupeKey, isValidCnpj, normalizeCnpj } from "@ap/domain";
import { asInteger, asString, FIELD, fieldValue } from "./extraction.js";

type Fields = readonly { name: string; value: unknown }[];

const isoDate = (v: unknown) => {
  const s = asString(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

export function businessKey(fields: Fields, chave: string | null): string | null {
  if (chave) return invoiceDedupeKey({ kind: "nfe", chaveAcesso: chave });
  const cnpj = asString(fieldValue(fields, FIELD.supplierCnpj));
  const number = asString(fieldValue(fields, FIELD.number));
  const total = asInteger(fieldValue(fields, FIELD.total));
  if (!cnpj || !number || total === null || !isValidCnpj(cnpj)) return null;
  const series = asString(fieldValue(fields, FIELD.series));
  try {
    return invoiceDedupeKey({
      kind: "other",
      supplierCnpj: cnpj,
      number,
      ...(series ? { series } : {}),
      amount: centavos(total),
    });
  } catch {
    return null;
  }
}

/**
 * The invoice row mirrors its fields so lists and checks can query columns.
 * Extraction and human corrections both go through here.
 */
export function invoiceColumnsFromFields(fields: Fields, chave: string | null) {
  const cnpj = asString(fieldValue(fields, FIELD.supplierCnpj));
  return {
    supplierCnpj: cnpj ? normalizeCnpj(cnpj) : "",
    supplierName: asString(fieldValue(fields, FIELD.supplierName)) ?? "",
    number: asString(fieldValue(fields, FIELD.number)) ?? "",
    series: asString(fieldValue(fields, FIELD.series)),
    issueDate: isoDate(fieldValue(fields, FIELD.issueDate)),
    dueDate: isoDate(fieldValue(fields, FIELD.dueDate)),
    totalCentavos: Math.max(0, asInteger(fieldValue(fields, FIELD.total)) ?? 0),
    linhaDigitavel: asString(fieldValue(fields, FIELD.linhaDigitavel)),
    beneficiaryCnpj: asString(fieldValue(fields, FIELD.beneficiaryCnpj)),
    pixKey: asString(fieldValue(fields, FIELD.pixKey)),
    businessKey: businessKey(fields, chave),
    ...(chave ? { chaveAcesso: chave } : {}),
  };
}
