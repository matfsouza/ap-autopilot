import { QUANTITY_SCALE, quantity, type Quantity } from "./decimal.js";
import { centavos, withinTolerance, type Centavos } from "./money.js";

export interface InvoiceLine {
  readonly code: string;
  readonly quantity: Quantity;
  readonly total: Centavos;
}

export interface PurchaseOrderLine {
  readonly code: string;
  readonly quantity: Quantity;
  readonly unitPrice: Centavos;
}

export interface ReceiptLine {
  readonly code: string;
  readonly quantity: Quantity;
}

export interface ThreeWayMatchInput {
  readonly invoice: { readonly lines: readonly InvoiceLine[]; readonly total: Centavos };
  readonly po: { readonly lines: readonly PurchaseOrderLine[] };
  readonly receipt: { readonly lines: readonly ReceiptLine[] };
  /** Allowed price difference in basis points. Defaults to 200 (2%). */
  readonly toleranceBp?: number;
}

export type LineStatus =
  | "ok"
  | "price_mismatch"
  | "quantity_exceeds_order"
  | "quantity_exceeds_receipt"
  | "not_ordered"
  | "not_invoiced";

export interface LineDiff {
  readonly code: string;
  readonly status: LineStatus;
  readonly invoicedQuantity: Quantity;
  readonly orderedQuantity: Quantity;
  readonly receivedQuantity: Quantity;
  readonly invoicedTotal: Centavos;
  /** PO unit price times the invoiced quantity. */
  readonly expectedTotal: Centavos;
}

export interface ThreeWayMatchResult {
  readonly matched: boolean;
  readonly lines: readonly LineDiff[];
  readonly invoicedTotal: Centavos;
  readonly expectedTotal: Centavos;
  /** invoicedTotal - expectedTotal, negative when the invoice is cheaper. */
  readonly difference: number;
  readonly totalWithinTolerance: boolean;
}

export const DEFAULT_TOLERANCE_BP = 200;

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function sumBy<T>(lines: readonly T[], code: (line: T) => string, value: (line: T) => number) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    const key = normalizeCode(code(line));
    totals.set(key, (totals.get(key) ?? 0) + value(line));
  }
  return totals;
}

// BigInt because unit price times a four-decimal quantity can pass 2^53.
function priceFor(unitPrice: number, qty: number): Centavos {
  const scaled = BigInt(unitPrice) * BigInt(qty);
  const scale = BigInt(QUANTITY_SCALE);
  return centavos(Number((scaled + scale / 2n) / scale));
}

function statusOf(
  diff: Omit<LineDiff, "status">,
  toleranceBp: number,
  ordered: boolean,
): LineStatus {
  if (!ordered) return "not_ordered";
  if (diff.invoicedQuantity === 0) return "not_invoiced";
  if (diff.invoicedQuantity > diff.orderedQuantity) return "quantity_exceeds_order";
  if (diff.invoicedQuantity > diff.receivedQuantity) return "quantity_exceeds_receipt";
  if (!withinTolerance(diff.invoicedTotal, diff.expectedTotal, toleranceBp))
    return "price_mismatch";
  return "ok";
}

/**
 * Compares invoice, purchase order and goods receipt line by line (lines are joined by
 * product code). A partial invoice is fine; billing for more than was ordered or received,
 * or at a price outside the tolerance, is not.
 */
export function threeWayMatch(input: ThreeWayMatchInput): ThreeWayMatchResult {
  const toleranceBp = input.toleranceBp ?? DEFAULT_TOLERANCE_BP;
  const invoicedQty = sumBy(
    input.invoice.lines,
    (l) => l.code,
    (l) => l.quantity,
  );
  const invoicedTotals = sumBy(
    input.invoice.lines,
    (l) => l.code,
    (l) => l.total,
  );
  const orderedQty = sumBy(
    input.po.lines,
    (l) => l.code,
    (l) => l.quantity,
  );
  const received = sumBy(
    input.receipt.lines,
    (l) => l.code,
    (l) => l.quantity,
  );
  const unitPrices = new Map(input.po.lines.map((l) => [normalizeCode(l.code), l.unitPrice]));

  const codes = [...new Set([...invoicedQty.keys(), ...orderedQty.keys()])];
  const lines = codes.map((code): LineDiff => {
    const invoiced = invoicedQty.get(code) ?? 0;
    const base = {
      code,
      invoicedQuantity: quantity(invoiced),
      orderedQuantity: quantity(orderedQty.get(code) ?? 0),
      receivedQuantity: quantity(received.get(code) ?? 0),
      invoicedTotal: centavos(invoicedTotals.get(code) ?? 0),
      expectedTotal: priceFor(unitPrices.get(code) ?? 0, invoiced),
    };
    return { ...base, status: statusOf(base, toleranceBp, unitPrices.has(code)) };
  });

  const expectedTotal = centavos(lines.reduce((sum, line) => sum + line.expectedTotal, 0));
  const totalWithinTolerance = withinTolerance(input.invoice.total, expectedTotal, toleranceBp);
  return {
    matched:
      totalWithinTolerance &&
      lines.every((line) => line.status === "ok" || line.status === "not_invoiced"),
    lines,
    invoicedTotal: input.invoice.total,
    expectedTotal,
    difference: input.invoice.total - expectedTotal,
    totalWithinTolerance,
  };
}
