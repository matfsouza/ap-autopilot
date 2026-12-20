import { centavos, type Centavos } from "./money.js";

declare const quantityBrand: unique symbol;
/** Quantity in ten-thousandths of a unit, the precision NF-e uses for qCom. */
export type Quantity = number & { readonly [quantityBrand]: true };

export const QUANTITY_SCALE = 10_000;

export class DecimalFormatError extends Error {
  override name = "DecimalFormatError";
}

const MONEY = /^(\d{1,13})(?:\.(\d{1,2}))?$/;
const QUANTITY = /^(\d{1,11})(?:\.(\d{1,4}))?$/;

/** Parses a dot-decimal amount as written in NF-e and OFX ("1150.00") into centavos. */
export function parseDecimalCentavos(value: string): Centavos {
  const match = MONEY.exec(value.trim());
  if (!match) {
    throw new DecimalFormatError(`Not a decimal amount: "${value.slice(0, 40)}"`);
  }
  const [, units = "0", fraction = ""] = match;
  return centavos(Number(units) * 100 + Number(fraction.padEnd(2, "0")));
}

export function quantity(value: number): Quantity {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DecimalFormatError(`Quantity must be a non-negative integer, got ${value}`);
  }
  return value as Quantity;
}

export function parseQuantity(value: string): Quantity {
  const match = QUANTITY.exec(value.trim());
  if (!match) {
    throw new DecimalFormatError(`Not a quantity: "${value.slice(0, 40)}"`);
  }
  const [, units = "0", fraction = ""] = match;
  return quantity(Number(units) * QUANTITY_SCALE + Number(fraction.padEnd(4, "0")));
}

export function formatQuantity(value: Quantity): string {
  const units = Math.trunc(value / QUANTITY_SCALE);
  const fraction = String(value % QUANTITY_SCALE)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return fraction === "" ? String(units) : `${units}.${fraction}`;
}
