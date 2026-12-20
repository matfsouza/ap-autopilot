import { isValidCnpj, normalizeCnpj } from "./cnpj.js";
import { isValidCpf, normalizeCpf } from "./cpf.js";

export type PixKeyType = "cpf" | "cnpj" | "email" | "phone" | "evp";

export type PixKey =
  | { readonly type: PixKeyType; readonly value: string }
  | { readonly type: "invalid"; readonly value: string };

const EVP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const BR_PHONE = /^\+55[1-9][1-9](?:9\d{8}|[2-8]\d{7})$/;
const MAX_EMAIL_LENGTH = 77;

/**
 * Classifies a Pix key using the DICT formats. CPF/CNPJ may come punctuated, phones may come
 * with spaces or dashes but must carry +55, since 11 bare digits would be ambiguous with a CPF.
 */
export function classifyPixKey(input: string): PixKey {
  const raw = input.trim();
  const lower = raw.toLowerCase();
  if (EVP.test(lower)) return { type: "evp", value: lower };
  if (raw.includes("@")) {
    return lower.length <= MAX_EMAIL_LENGTH && EMAIL.test(lower)
      ? { type: "email", value: lower }
      : { type: "invalid", value: raw };
  }
  if (raw.startsWith("+")) {
    const phone = raw.replace(/[\s()-]/g, "");
    return BR_PHONE.test(phone) ? { type: "phone", value: phone } : { type: "invalid", value: raw };
  }
  if (isValidCpf(raw)) return { type: "cpf", value: normalizeCpf(raw) };
  if (isValidCnpj(raw)) return { type: "cnpj", value: normalizeCnpj(raw) };
  return { type: "invalid", value: raw };
}

export type PixOwnership = "owned" | "not_owned" | "unknown";

/**
 * Whether a Pix key can be tied to the supplier's CNPJ without asking the DICT.
 * A CNPJ key from another branch of the same company (same 8-character root) counts as owned.
 * For other key types pass the document the DICT returned, if the caller looked it up.
 */
export function pixKeyBelongsTo(
  key: string,
  supplierCnpj: string,
  dictOwnerDocument?: string,
): PixOwnership {
  const parsed = classifyPixKey(key);
  if (parsed.type === "invalid" || !isValidCnpj(supplierCnpj)) return "not_owned";
  const supplierRoot = normalizeCnpj(supplierCnpj).slice(0, 8);

  const owner = parsed.type === "cnpj" ? parsed.value : dictOwnerDocument;
  if (owner === undefined) return "unknown";
  const ownerCnpj = normalizeCnpj(owner);
  if (!isValidCnpj(ownerCnpj)) return "not_owned";
  return ownerCnpj.slice(0, 8) === supplierRoot ? "owned" : "not_owned";
}
