import { formatQuantity, parseQuantity, quantity, QUANTITY_SCALE, type Quantity } from "@ap/domain";

/** numeric(15,4) comes back as a float; snap it to the scaled integer. */
export const fromDb = (value: number): Quantity => quantity(Math.round(value * QUANTITY_SCALE));
export const toDb = (value: Quantity): number => value / QUANTITY_SCALE;
export const parse = (value: string): Quantity => parseQuantity(value);
export const format = (value: Quantity): string => formatQuantity(value);

/** quantity × unit price, rounded half up, in BigInt so large lines cannot lose precision. */
export function lineTotal(qty: Quantity, unitPriceCentavos: number): number {
  const scale = BigInt(QUANTITY_SCALE);
  const total = (BigInt(qty) * BigInt(unitPriceCentavos) + scale / 2n) / scale;
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("line total is too large");
  return Number(total);
}
