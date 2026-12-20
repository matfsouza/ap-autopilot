/**
 * CNPJ validation, including the alphanumeric format adopted by the Receita
 * Federal from July 2026 (e.g. "12.ABC.345/01DE-35").
 *
 * Algorithm (same for numeric and alphanumeric CNPJs):
 * - The first 12 characters are the base; the last 2 are numeric check digits.
 * - Each character is converted to (ASCII code − 48): "0"–"9" → 0–9, "A" → 17, "B" → 18, …
 * - Check digit = 11 − (weighted sum mod 11), or 0 when the remainder is 0 or 1.
 */

const WEIGHTS_FIRST = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const WEIGHTS_SECOND = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const SHAPE = /^[0-9A-Z]{12}\d{2}$/;

/** Removes punctuation and uppercases: "12.abc.345/01de-35" → "12ABC34501DE35". */
export function normalizeCnpj(input: string): string {
  return input.replace(/[.\-/\s]/g, "").toUpperCase();
}

function checkDigit(chars: string, weights: number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += (chars.charCodeAt(i) - 48) * (weights[i] ?? 0);
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

export function isValidCnpj(input: string): boolean {
  const cnpj = normalizeCnpj(input);
  if (!SHAPE.test(cnpj)) return false;
  // "00000000000000", "11111111111111"… pass the math but are not real CNPJs.
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const first = checkDigit(cnpj, WEIGHTS_FIRST);
  const second = checkDigit(cnpj.slice(0, 12) + String(first), WEIGHTS_SECOND);
  return cnpj.endsWith(`${first}${second}`);
}

/** Formats a valid CNPJ as "12.ABC.345/01DE-35". Throws on invalid input. */
export function formatCnpj(input: string): string {
  const cnpj = normalizeCnpj(input);
  if (!isValidCnpj(cnpj)) {
    throw new Error(`Invalid CNPJ: "${input}"`);
  }
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
}
