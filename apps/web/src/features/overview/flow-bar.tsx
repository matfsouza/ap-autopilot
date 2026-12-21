import { Link } from "@tanstack/react-router";
import type { InvoiceStatus, MetricsSummary } from "@/api/types";
import { integer } from "@/lib/format";

const STAGES: { label: string; statuses: InvoiceStatus[]; color: string; filter: InvoiceStatus }[] =
  [
    {
      label: "Lendo",
      statuses: ["received", "extracted", "validated"],
      color: "var(--tag-gray-dot)",
      filter: "received",
    },
    {
      label: "Em revisão",
      statuses: ["needs_review"],
      color: "var(--tag-peach-dot)",
      filter: "needs_review",
    },
    { label: "Bloqueadas", statuses: ["blocked"], color: "var(--tag-red-dot)", filter: "blocked" },
    {
      label: "Aguardando aprovação",
      statuses: ["pending_approval"],
      color: "var(--tag-yellow-dot)",
      filter: "pending_approval",
    },
    {
      label: "A pagar",
      statuses: ["auto_approved", "approved", "scheduled", "payment_failed"],
      color: "var(--tag-sky-dot)",
      filter: "scheduled",
    },
    {
      label: "Pagas",
      statuses: ["paid", "reconciled"],
      color: "var(--tag-mint-dot)",
      filter: "paid",
    },
  ];

export function FlowBar({ byStatus }: { byStatus: MetricsSummary["byStatus"] }) {
  const stages = STAGES.map((stage) => ({
    ...stage,
    count: stage.statuses.reduce((sum, status) => sum + (byStatus[status] ?? 0), 0),
  }));
  const total = stages.reduce((sum, stage) => sum + stage.count, 0) || 1;

  return (
    <section aria-labelledby="flow-title" className="rounded-lg border border-rule bg-sheet p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="flow-title" className="font-semibold">
          Onde estão as notas
        </h2>
        <p className="tnum text-xs text-ink-3">{integer(total)} no total</p>
      </div>
      <div className="mt-3 flex h-2 gap-[3px] overflow-hidden rounded-full" aria-hidden>
        {stages.map((stage) =>
          stage.count ? (
            <span
              key={stage.label}
              className="h-full"
              style={{ flexGrow: stage.count, background: stage.color }}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {stages.map((stage) => (
          <li key={stage.label}>
            <Link
              to="/notas"
              search={{ status: stage.filter }}
              className="group inline-flex items-center gap-2 rounded-sm text-xs text-ink-2 transition-colors duration-100 hover:text-ink"
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: stage.color }}
              />
              {stage.label}
              <span className="tnum font-semibold text-ink">{integer(stage.count)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
