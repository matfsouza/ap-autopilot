import type { ReconcileResult } from "@ap/domain";

export interface LineGroups {
  matched: { fitId: string; paymentId: string; evidence: "cnpj" | "name" | "amount_and_date" }[];
  ambiguous: { fitId: string; paymentIds: string[] }[];
  unmatched: string[];
}

/**
 * The domain reports ambiguity per payment; a person settling it looks at
 * one bank line at a time, so regroup by line.
 */
export function groupByLine(result: ReconcileResult): LineGroups {
  const byLine = new Map<string, Set<string>>();
  for (const { paymentId, candidates } of result.ambiguous) {
    for (const fitId of candidates) {
      const payments = byLine.get(fitId) ?? new Set<string>();
      payments.add(paymentId);
      byLine.set(fitId, payments);
    }
  }
  const matchedLines = new Set(result.matched.map((pair) => pair.fitId));
  for (const fitId of matchedLines) byLine.delete(fitId);
  return {
    matched: result.matched.map(({ fitId, paymentId, evidence }) => ({
      fitId,
      paymentId,
      evidence,
    })),
    ambiguous: [...byLine].map(([fitId, payments]) => ({ fitId, paymentIds: [...payments] })),
    unmatched: result.unmatchedTransactions.filter((fitId) => !byLine.has(fitId)),
  };
}
