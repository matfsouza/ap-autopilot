import type { InvoiceStatus, InvoiceSummary } from "@/api/types";

export interface Bucket {
  count: number;
  totalCentavos: number;
}

export interface InboxSummary {
  byStatus: Partial<Record<InvoiceStatus, Bucket>>;
  /** Approved or scheduled, due from today through the next 7 days. */
  dueThisWeek: Bucket;
}

const PAYABLE: ReadonlySet<InvoiceStatus> = new Set([
  "auto_approved",
  "approved",
  "scheduled",
  "payment_failed",
]);

/** Adds days to a YYYY-MM-DD date without touching time zones. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today's date in São Paulo, as YYYY-MM-DD. */
export function todayInBrazil(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

export function summarize(invoices: readonly InvoiceSummary[], today: string): InboxSummary {
  const byStatus: InboxSummary["byStatus"] = {};
  const dueThisWeek: Bucket = { count: 0, totalCentavos: 0 };
  const weekEnd = addDays(today, 7);
  for (const invoice of invoices) {
    const bucket = (byStatus[invoice.status] ??= { count: 0, totalCentavos: 0 });
    bucket.count += 1;
    bucket.totalCentavos += invoice.totalCentavos;
    const due = invoice.dueDate;
    if (PAYABLE.has(invoice.status) && due && due >= today && due <= weekEnd) {
      dueThisWeek.count += 1;
      dueThisWeek.totalCentavos += invoice.totalCentavos;
    }
  }
  return { byStatus, dueThisWeek };
}
