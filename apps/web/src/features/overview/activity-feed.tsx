import { Link } from "@tanstack/react-router";
import { useActivity } from "@/api/live";
import type { InvoiceStatus, InvoiceSummary } from "@/api/types";
import { LiveIndicator } from "@/components/live-indicator";
import { StatusPill } from "@/components/status-pill";
import { cn } from "@/lib/cn";
import { money, time } from "@/lib/format";

interface Row {
  key: string;
  id: string;
  status: InvoiceStatus;
  at: string;
}

const VISIBLE = 9;

export function ActivityFeed({ invoices }: { invoices: InvoiceSummary[] }) {
  const live = useActivity();
  const fresh = new Set(live.map((row) => row.key));
  const byId = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const fallback: Row[] = invoices.slice(0, VISIBLE).map((invoice) => ({
    key: invoice.id,
    id: invoice.id,
    status: invoice.status,
    at: invoice.receivedAt,
  }));
  const rows: Row[] = [...live, ...fallback]
    .filter((row, index, all) => all.findIndex((other) => other.key === row.key) === index)
    .slice(0, VISIBLE);

  return (
    <section
      aria-labelledby="feed-title"
      className="@container rounded-lg border border-rule bg-sheet"
    >
      <div className="flex items-center justify-between border-b border-rule px-4 py-3">
        <h2 id="feed-title" className="font-semibold">
          Atividade
        </h2>
        <LiveIndicator />
      </div>
      <ol aria-live="polite" aria-relevant="additions" className="divide-y divide-rule">
        {rows.map((row) => {
          const invoice = byId.get(row.id);
          return (
            <li key={row.key} className={cn("feed-item", fresh.has(row.key) && "live-flash")}>
              <Link
                to="/notas/$invoiceId"
                params={{ invoiceId: row.id }}
                className="grid grid-cols-[3.75rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 @[23rem]:grid-cols-[3.75rem_minmax(0,1fr)_auto] @[23rem]:items-center px-4 py-2.5 transition-colors duration-100 hover:bg-well"
              >
                <time dateTime={row.at} className="tnum text-xs text-ink-3">
                  {time(row.at)}
                </time>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">
                    {invoice?.supplierName ?? "Nova nota"}
                  </span>
                  <span className="tnum block truncate text-xs text-ink-3">
                    {invoice
                      ? `NF ${invoice.number} · ${money(invoice.totalCentavos)}`
                      : "carregando…"}
                  </span>
                </span>
                <StatusPill
                  status={row.status}
                  className="col-start-2 justify-self-start @[23rem]:col-start-auto"
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
