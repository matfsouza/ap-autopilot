import { isValidChaveAcesso, normalizeChaveAcesso } from "./chave-acesso.js";
import { isValidCnpj, normalizeCnpj } from "./cnpj.js";
import type { Centavos } from "./money.js";

export type DedupeInput =
  | { readonly kind: "nfe"; readonly chaveAcesso: string }
  | {
      readonly kind: "other";
      readonly supplierCnpj: string;
      readonly number: string;
      readonly series?: string;
      readonly amount: Centavos;
    };

export class DedupeKeyError extends Error {
  override name = "DedupeKeyError";
}

// "NF 000123", "nf-123" and "123" are the same bill when they come from the same supplier.
export function normalizeDocumentNumber(value: string): string {
  return value
    .toUpperCase()
    .replace(/^\s*(?:NFS-?E|NF-?E|NF|N[º°])(?![A-Z])/, "")
    .replace(/[^0-9A-Z]/g, "")
    .replace(/^0+(?=.)/, "");
}

export function invoiceDedupeKey(input: DedupeInput): string {
  if (input.kind === "nfe") {
    const chave = normalizeChaveAcesso(input.chaveAcesso);
    if (!isValidChaveAcesso(chave)) {
      throw new DedupeKeyError("Cannot build a dedupe key from an invalid chave de acesso");
    }
    return `nfe:${chave}`;
  }

  if (!isValidCnpj(input.supplierCnpj)) {
    throw new DedupeKeyError("Cannot build a dedupe key without a valid supplier CNPJ");
  }
  const number = normalizeDocumentNumber(input.number);
  if (number === "") {
    throw new DedupeKeyError("Cannot build a dedupe key without a document number");
  }
  const series = normalizeDocumentNumber(input.series ?? "");
  return `doc:${normalizeCnpj(input.supplierCnpj)}:${number}:${series}:${input.amount}`;
}
