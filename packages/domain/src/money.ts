/**
 * Money as integer centavos (ADR 0004).
 *
 * `Centavos` is a "branded" number: at runtime it is a plain integer, but the
 * type system refuses to mix it with arbitrary numbers. You can only obtain one
 * through `centavos()` or `parseBRL()`, which validate the value.
 */
declare const centavosBrand: unique symbol;
export type Centavos = number & { readonly [centavosBrand]: true };

export class MoneyError extends Error {
  override name = "MoneyError";
}

/** Wraps an integer amount of centavos, rejecting fractions, negatives and unsafe integers. */
export function centavos(value: number): Centavos {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Centavos must be a safe integer, got ${value}`);
  }
  if (value < 0) {
    throw new MoneyError(`Centavos cannot be negative, got ${value}`);
  }
  return value as Centavos;
}

// Accepts "1.150,00", "1150,00", "1150,5", "1150" with an optional "R$" prefix.
const GROUPED = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/;
const PLAIN = /^\d+(?:,\d{1,2})?$/;

/**
 * Parses a Brazilian-formatted amount into centavos without ever using floats.
 *
 * @example parseBRL("R$ 1.150,00") // 115000
 */
export function parseBRL(input: string): Centavos {
  const text = input.replace(/^\s*R\$\s*/i, "").trim();
  if (!GROUPED.test(text) && !PLAIN.test(text)) {
    throw new MoneyError(`Not a valid BRL amount: "${input}"`);
  }
  const [reais = "0", fraction = ""] = text.replace(/\./g, "").split(",");
  return centavos(Number(reais) * 100 + Number(fraction.padEnd(2, "0")));
}

/**
 * Formats centavos as "R$ 1.150,00". Implemented by hand (no Intl) so the output
 * is identical on every machine and in CI.
 */
export function formatBRL(amount: Centavos): string {
  const reais = Math.trunc(amount / 100);
  const cents = String(amount % 100).padStart(2, "0");
  const grouped = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${grouped},${cents}`;
}

export function addMoney(...amounts: Centavos[]): Centavos {
  return centavos(amounts.reduce<number>((sum, value) => sum + value, 0));
}

/**
 * True when `actual` differs from `expected` by at most `basisPoints`
 * (1 basis point = 0.01%; 200 bp = 2%). Pure integer arithmetic, no rounding.
 *
 * Used by the three-way match: an invoice may differ slightly from the
 * purchase order (freight, rounding) but not by more than the tolerance.
 */
export function withinTolerance(
  actual: Centavos,
  expected: Centavos,
  basisPoints: number,
): boolean {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) {
    throw new MoneyError(`basisPoints must be a non-negative integer, got ${basisPoints}`);
  }
  return Math.abs(actual - expected) * 10_000 <= expected * basisPoints;
}
