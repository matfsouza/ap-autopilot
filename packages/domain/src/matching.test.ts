import { describe, expect, it } from "vitest";
import { parseQuantity } from "./decimal.js";
import { threeWayMatch, type ThreeWayMatchInput } from "./matching.js";
import { centavos } from "./money.js";

const q = parseQuantity;
const brl = centavos;

const po = {
  lines: [
    { code: "PAP-A4", quantity: q("10"), unitPrice: brl(2_500) },
    { code: "TON-85A", quantity: q("2"), unitPrice: brl(45_000) },
  ],
};
const receipt = {
  lines: [
    { code: "PAP-A4", quantity: q("10") },
    { code: "TON-85A", quantity: q("2") },
  ],
};

function input(overrides: Partial<ThreeWayMatchInput> = {}): ThreeWayMatchInput {
  return {
    invoice: {
      lines: [
        { code: "PAP-A4", quantity: q("10"), total: brl(25_000) },
        { code: "TON-85A", quantity: q("2"), total: brl(90_000) },
      ],
      total: brl(115_000),
    },
    po,
    receipt,
    ...overrides,
  };
}

describe("threeWayMatch", () => {
  it("matches an invoice that agrees with order and receipt", () => {
    const result = threeWayMatch(input());
    expect(result.matched).toBe(true);
    expect(result.difference).toBe(0);
    expect(result.lines.map((line) => line.status)).toEqual(["ok", "ok"]);
  });

  it("accepts a price difference inside the default 2%", () => {
    const result = threeWayMatch(
      input({
        invoice: {
          lines: [
            { code: "PAP-A4", quantity: q("10"), total: brl(25_400) },
            { code: "TON-85A", quantity: q("2"), total: brl(90_000) },
          ],
          total: brl(115_400),
        },
      }),
    );
    expect(result.matched).toBe(true);
    expect(result.difference).toBe(400);
  });

  it("flags the R$ 1.000 order billed at R$ 1.150", () => {
    const result = threeWayMatch({
      invoice: {
        lines: [{ code: "X", quantity: q("1"), total: brl(115_000) }],
        total: brl(115_000),
      },
      po: { lines: [{ code: "X", quantity: q("1"), unitPrice: brl(100_000) }] },
      receipt: { lines: [{ code: "X", quantity: q("1") }] },
    });
    expect(result.matched).toBe(false);
    expect(result.lines[0]?.status).toBe("price_mismatch");
    expect(result.difference).toBe(15_000);
  });

  it("accepts a partial invoice and reports the lines not billed yet", () => {
    const result = threeWayMatch(
      input({
        invoice: {
          lines: [{ code: "PAP-A4", quantity: q("4"), total: brl(10_000) }],
          total: brl(10_000),
        },
      }),
    );
    expect(result.matched).toBe(true);
    expect(result.lines.find((l) => l.code === "TON-85A")?.status).toBe("not_invoiced");
    expect(result.expectedTotal).toBe(10_000);
  });

  it("refuses billing for more than was received", () => {
    const result = threeWayMatch(
      input({
        receipt: {
          lines: [
            { code: "PAP-A4", quantity: q("6") },
            { code: "TON-85A", quantity: q("2") },
          ],
        },
      }),
    );
    expect(result.matched).toBe(false);
    expect(result.lines[0]).toMatchObject({
      status: "quantity_exceeds_receipt",
      receivedQuantity: q("6"),
    });
  });

  it("refuses billing for more than was ordered", () => {
    const result = threeWayMatch(
      input({
        invoice: {
          lines: [{ code: "TON-85A", quantity: q("3"), total: brl(135_000) }],
          total: brl(135_000),
        },
        receipt: { lines: [{ code: "TON-85A", quantity: q("3") }] },
      }),
    );
    expect(result.lines.find((l) => l.code === "TON-85A")?.status).toBe("quantity_exceeds_order");
  });

  it("refuses an item that is not on the order", () => {
    const result = threeWayMatch(
      input({
        invoice: {
          lines: [{ code: "CAFE-1KG", quantity: q("1"), total: brl(4_000) }],
          total: brl(4_000),
        },
      }),
    );
    expect(result.matched).toBe(false);
    expect(result.lines[0]).toMatchObject({
      code: "CAFE-1KG",
      status: "not_ordered",
      expectedTotal: 0,
    });
  });

  it("catches a total padded beyond the lines (freight or fees slipped in)", () => {
    const base = input();
    const result = threeWayMatch({ ...base, invoice: { ...base.invoice, total: brl(130_000) } });
    expect(result.lines.every((line) => line.status === "ok")).toBe(true);
    expect(result.totalWithinTolerance).toBe(false);
    expect(result.matched).toBe(false);
  });

  it("joins lines by code regardless of case, spacing or repetition", () => {
    const result = threeWayMatch(
      input({
        invoice: {
          lines: [
            { code: " pap-a4", quantity: q("5"), total: brl(12_500) },
            { code: "PAP-A4 ", quantity: q("5"), total: brl(12_500) },
            { code: "ton-85a", quantity: q("2"), total: brl(90_000) },
          ],
          total: brl(115_000),
        },
      }),
    );
    expect(result.matched).toBe(true);
    expect(result.lines).toHaveLength(2);
  });

  it("rounds fractional quantities to the nearest centavo", () => {
    const result = threeWayMatch({
      invoice: {
        lines: [{ code: "FIO", quantity: q("2.3333"), total: brl(2_333) }],
        total: brl(2_333),
      },
      po: { lines: [{ code: "FIO", quantity: q("3"), unitPrice: brl(1_000) }] },
      receipt: { lines: [{ code: "FIO", quantity: q("3") }] },
      toleranceBp: 0,
    });
    expect(result.expectedTotal).toBe(2_333);
    expect(result.matched).toBe(true);
  });

  it("does not lose precision on very large orders", () => {
    const result = threeWayMatch({
      invoice: {
        lines: [{ code: "A", quantity: q("99999999.9999"), total: brl(9_999_999_999_990) }],
        total: brl(9_999_999_999_990),
      },
      po: { lines: [{ code: "A", quantity: q("99999999.9999"), unitPrice: brl(100_000) }] },
      receipt: { lines: [{ code: "A", quantity: q("99999999.9999") }] },
      toleranceBp: 0,
    });
    expect(result.expectedTotal).toBe(9_999_999_999_990);
    expect(result.matched).toBe(true);
  });

  it("with zero tolerance requires the exact price", () => {
    const base = input();
    const result = threeWayMatch({
      ...base,
      invoice: {
        lines: [
          { code: "PAP-A4", quantity: q("10"), total: brl(25_001) },
          { code: "TON-85A", quantity: q("2"), total: brl(90_000) },
        ],
        total: brl(115_001),
      },
      toleranceBp: 0,
    });
    expect(result.lines[0]?.status).toBe("price_mismatch");
  });
});
