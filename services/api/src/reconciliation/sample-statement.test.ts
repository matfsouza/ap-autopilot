import { localDate, parseOfx, reconcile, centavos } from "@ap/domain";
import { describe, expect, it } from "vitest";
import { buildSampleStatement } from "./sample-statement.js";

describe("buildSampleStatement", () => {
  it("parses and produces a match, an ambiguity and an unknown fee", () => {
    const paid = [
      {
        amountCentavos: 115_000,
        paidOn: localDate("2026-12-18"),
        payeeName: "Papelaria Ficticia",
        payeeCnpj: "11222333000181",
      },
      {
        amountCentavos: 89_990,
        paidOn: localDate("2026-12-19"),
        payeeName: "Transporte Exemplo",
        payeeCnpj: "11444777000161",
      },
    ];
    const transactions = parseOfx(buildSampleStatement(paid, localDate("2026-12-20")));
    expect(transactions).toHaveLength(4);
    expect(transactions[0]).toMatchObject({ direction: "debit", amount: 115_000 });

    const result = reconcile(
      paid.map((p, i) => ({
        id: `p${i}`,
        amount: centavos(p.amountCentavos),
        paidOn: p.paidOn,
        payeeName: p.payeeName,
        payeeCnpj: p.payeeCnpj,
      })),
      transactions,
    );
    expect(result.matched.map((m) => m.paymentId)).toEqual(["p1"]);
    expect(result.ambiguous).toEqual([
      { paymentId: "p0", candidates: ["DEMO-00001", "DEMO-DUP01"] },
    ]);
    expect(result.unmatchedTransactions).toEqual(["DEMO-00001", "DEMO-DUP01", "DEMO-TAR01"]);
  });
});
