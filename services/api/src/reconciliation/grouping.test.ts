import { describe, expect, it } from "vitest";
import { groupByLine } from "./grouping.js";

describe("groupByLine", () => {
  it("turns per-payment ambiguity into per-line candidates", () => {
    const groups = groupByLine({
      matched: [{ paymentId: "p1", fitId: "t1", evidence: "cnpj" }],
      ambiguous: [
        { paymentId: "p2", candidates: ["t2", "t3"] },
        { paymentId: "p3", candidates: ["t2"] },
      ],
      unmatchedPayments: [],
      unmatchedTransactions: ["t2", "t3", "t4"],
    });
    expect(groups.matched).toEqual([{ fitId: "t1", paymentId: "p1", evidence: "cnpj" }]);
    expect(groups.ambiguous).toEqual([
      { fitId: "t2", paymentIds: ["p2", "p3"] },
      { fitId: "t3", paymentIds: ["p2"] },
    ]);
    expect(groups.unmatched).toEqual(["t4"]);
  });

  it("never lists a matched line as ambiguous", () => {
    const groups = groupByLine({
      matched: [{ paymentId: "p1", fitId: "t1", evidence: "name" }],
      ambiguous: [{ paymentId: "p2", candidates: ["t1"] }],
      unmatchedPayments: [],
      unmatchedTransactions: [],
    });
    expect(groups.ambiguous).toEqual([]);
  });
});
