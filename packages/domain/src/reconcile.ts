import { daysBetween, type LocalDate } from "./calendar.js";
import { normalizeCnpj } from "./cnpj.js";
import type { Centavos } from "./money.js";
import type { BankTransaction } from "./ofx.js";

export interface PaymentRecord {
  readonly id: string;
  readonly amount: Centavos;
  readonly paidOn: LocalDate;
  readonly payeeName?: string;
  readonly payeeCnpj?: string;
}

export interface ReconcileOptions {
  /** How many days the bank may post before or after the payment date. Defaults to 3. */
  readonly dateWindowDays?: number;
}

export interface ReconciledPair {
  readonly paymentId: string;
  readonly fitId: string;
  readonly evidence: "cnpj" | "name" | "amount_and_date";
}

export interface AmbiguousPayment {
  readonly paymentId: string;
  readonly candidates: readonly string[];
}

export interface ReconcileResult {
  readonly matched: readonly ReconciledPair[];
  readonly ambiguous: readonly AmbiguousPayment[];
  readonly unmatchedPayments: readonly string[];
  readonly unmatchedTransactions: readonly string[];
}

const COMPANY_SUFFIXES = new Set([
  "LTDA",
  "EIRELI",
  "ME",
  "EPP",
  "SA",
  "S/A",
  "CIA",
  "COMERCIO",
  "SERVICOS",
]);

function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
}

function nameTokens(name: string): string[] {
  return plain(name)
    .split(/[^A-Z0-9/]+/)
    .filter((token) => token.length >= 4 && !COMPANY_SUFFIXES.has(token));
}

function evidenceFor(payment: PaymentRecord, tx: BankTransaction): ReconciledPair["evidence"] {
  const text = plain(`${tx.name ?? ""} ${tx.memo ?? ""}`);
  if (payment.payeeCnpj !== undefined) {
    const root = normalizeCnpj(payment.payeeCnpj).slice(0, 8);
    if (root.length === 8 && text.replace(/[.\-/\s]/g, "").includes(root)) return "cnpj";
  }
  const words = new Set(text.split(/[^A-Z0-9/]+/));
  if (payment.payeeName !== undefined && nameTokens(payment.payeeName).some((t) => words.has(t))) {
    return "name";
  }
  return "amount_and_date";
}

const STRENGTH = { cnpj: 2, name: 1, amount_and_date: 0 } as const;

/**
 * Pairs each payment with one bank debit of exactly the same amount posted inside the date
 * window. When several debits qualify, a CNPJ or payee name in the memo breaks the tie; if it
 * still cannot, or two payments want the same debit, they are reported as ambiguous for a
 * person to settle instead of guessing.
 */
export function reconcile(
  payments: readonly PaymentRecord[],
  transactions: readonly BankTransaction[],
  options: ReconcileOptions = {},
): ReconcileResult {
  const window = options.dateWindowDays ?? 3;
  if (!Number.isSafeInteger(window) || window < 0) {
    throw new RangeError(`dateWindowDays must be a non-negative integer, got ${window}`);
  }
  const debits = transactions.filter((tx) => tx.direction === "debit");

  const tentative = new Map<string, ReconciledPair>();
  const ambiguous: AmbiguousPayment[] = [];
  for (const payment of payments) {
    const candidates = debits
      .filter((tx) => tx.amount === payment.amount)
      .filter((tx) => Math.abs(daysBetween(payment.paidOn, tx.postedOn)) <= window)
      .map((tx) => ({ fitId: tx.fitId, evidence: evidenceFor(payment, tx) }));
    if (candidates.length === 0) continue;
    const best = Math.max(...candidates.map((c) => STRENGTH[c.evidence]));
    const top = candidates.filter((c) => STRENGTH[c.evidence] === best);
    if (top.length === 1 && top[0]) {
      tentative.set(payment.id, { paymentId: payment.id, ...top[0] });
    } else {
      ambiguous.push({ paymentId: payment.id, candidates: top.map((c) => c.fitId) });
    }
  }

  const claims = new Map<string, number>();
  for (const pair of tentative.values()) claims.set(pair.fitId, (claims.get(pair.fitId) ?? 0) + 1);
  const matched: ReconciledPair[] = [];
  for (const pair of tentative.values()) {
    if ((claims.get(pair.fitId) ?? 0) > 1) {
      ambiguous.push({ paymentId: pair.paymentId, candidates: [pair.fitId] });
    } else {
      matched.push(pair);
    }
  }

  const matchedPayments = new Set(matched.map((pair) => pair.paymentId));
  const ambiguousPayments = new Set(ambiguous.map((entry) => entry.paymentId));
  const usedTransactions = new Set(matched.map((pair) => pair.fitId));
  return {
    matched,
    ambiguous,
    unmatchedPayments: payments
      .map((p) => p.id)
      .filter((id) => !matchedPayments.has(id) && !ambiguousPayments.has(id)),
    unmatchedTransactions: debits.map((tx) => tx.fitId).filter((id) => !usedTransactions.has(id)),
  };
}
