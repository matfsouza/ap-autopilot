import { describe, expect, it } from "vitest";
import { localDate } from "./calendar.js";
import { centavos } from "./money.js";
import type { BankTransaction } from "./ofx.js";
import { reconcile, type PaymentRecord } from "./reconcile.js";

function debit(fitId: string, amount: number, postedOn: string, memo?: string): BankTransaction {
  return {
    fitId,
    type: "DEBIT",
    direction: "debit",
    amount: centavos(amount),
    postedOn: localDate(postedOn),
    ...(memo !== undefined && { memo }),
  };
}

function payment(
  id: string,
  amount: number,
  paidOn: string,
  extra: Partial<PaymentRecord> = {},
): PaymentRecord {
  return { id, amount: centavos(amount), paidOn: localDate(paidOn), ...extra };
}

describe("reconcile", () => {
  it("pairs a payment with the single debit of the same amount", () => {
    const result = reconcile(
      [payment("p1", 115_000, "2026-12-15")],
      [debit("t1", 115_000, "2026-12-15")],
    );
    expect(result).toEqual({
      matched: [{ paymentId: "p1", fitId: "t1", evidence: "amount_and_date" }],
      ambiguous: [],
      unmatchedPayments: [],
      unmatchedTransactions: [],
    });
  });

  it("accepts a debit posted inside the window and refuses one outside it", () => {
    const txs = [debit("t1", 100, "2026-12-18")];
    expect(reconcile([payment("p1", 100, "2026-12-15")], txs).matched).toHaveLength(1);
    expect(reconcile([payment("p1", 100, "2026-12-14")], txs).unmatchedPayments).toEqual(["p1"]);
    expect(
      reconcile([payment("p1", 100, "2026-12-14")], txs, { dateWindowDays: 4 }).matched,
    ).toHaveLength(1);
  });

  it("never matches a different amount, even by one centavo, or a credit", () => {
    const credit: BankTransaction = { ...debit("t2", 100, "2026-12-15"), direction: "credit" };
    const result = reconcile(
      [payment("p1", 100, "2026-12-15")],
      [debit("t1", 101, "2026-12-15"), credit],
    );
    expect(result.unmatchedPayments).toEqual(["p1"]);
    expect(result.unmatchedTransactions).toEqual(["t1"]);
  });

  it("uses the CNPJ in the memo to pick between equal debits", () => {
    const result = reconcile(
      [payment("p1", 50_000, "2026-12-15", { payeeCnpj: "11.222.333/0001-81" })],
      [
        debit("t1", 50_000, "2026-12-15", "PIX OUTRA EMPRESA"),
        debit("t2", 50_000, "2026-12-15", "PIX 11.222.333/0001-81"),
      ],
    );
    expect(result.matched).toEqual([{ paymentId: "p1", fitId: "t2", evidence: "cnpj" }]);
    expect(result.unmatchedTransactions).toEqual(["t1"]);
  });

  it("uses the payee name, ignoring accents and company suffixes", () => {
    const result = reconcile(
      [payment("p1", 9_000, "2026-12-15", { payeeName: "Papelaria Ficticia Ltda" })],
      [
        debit("t1", 9_000, "2026-12-15", "PAG LTDA"),
        debit("t2", 9_000, "2026-12-15", "PIX PAPELARIA FICTÍCIA"),
      ],
    );
    expect(result.matched).toEqual([{ paymentId: "p1", fitId: "t2", evidence: "name" }]);
  });

  it("reports ambiguity instead of guessing between identical debits", () => {
    const result = reconcile(
      [payment("p1", 9_000, "2026-12-15")],
      [debit("t1", 9_000, "2026-12-15"), debit("t2", 9_000, "2026-12-16")],
    );
    expect(result.matched).toEqual([]);
    expect(result.ambiguous).toEqual([{ paymentId: "p1", candidates: ["t1", "t2"] }]);
    expect(result.unmatchedPayments).toEqual([]);
  });

  it("does not give one debit to two payments", () => {
    const result = reconcile(
      [payment("p1", 9_000, "2026-12-15"), payment("p2", 9_000, "2026-12-16")],
      [debit("t1", 9_000, "2026-12-15")],
    );
    expect(result.matched).toEqual([]);
    expect(result.ambiguous.map((a) => a.paymentId)).toEqual(["p1", "p2"]);
    expect(result.unmatchedTransactions).toEqual(["t1"]);
  });

  it("settles two equal payments when each memo names its payee", () => {
    const result = reconcile(
      [
        payment("p1", 9_000, "2026-12-15", { payeeName: "Transporte Exemplo" }),
        payment("p2", 9_000, "2026-12-15", { payeeName: "Grafica Modelo" }),
      ],
      [
        debit("t1", 9_000, "2026-12-15", "GRAFICA MODELO"),
        debit("t2", 9_000, "2026-12-15", "TRANSPORTE EXEMPLO"),
      ],
    );
    expect(result.matched.map((m) => [m.paymentId, m.fitId])).toEqual([
      ["p1", "t2"],
      ["p2", "t1"],
    ]);
  });

  it.each([-1, 1.5, Number.NaN])("refuses a date window of %s", (dateWindowDays) => {
    expect(() => reconcile([], [], { dateWindowDays })).toThrow(RangeError);
  });
});
