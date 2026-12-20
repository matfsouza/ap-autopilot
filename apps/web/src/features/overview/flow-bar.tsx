import { Link } from "@tanstack/react-router";
import type { InvoiceStatus, MetricsSummary } from "@/api/types";
import { integer } from "@/lib/format";

const STAGES: { label: string; statuses: InvoiceStatus[]; color: string; filter: InvoiceStatus }[] =
  [
    {
      label: "Lendo",
      statuses: ["received", "extracted", "validated"],
      color: "var(--rule-strong)",
      filter: "received",
    },
    {
      label: "Em revisão",
      statuses: ["needs_review"],
      color: "var(--warn)",
      filter: "needs_review",
    },
    { label: "Bloqueadas", statuses: ["blocked"], color: "var(--stamp)", filter: "blocked" },
    {
      label: "Aguardando aprovação",
      statuses: ["pending_approval"],
      color: "var(--pen)",
      filter: "pending_approval",
    },
    {
      label: "A pagar",
      statuses: ["auto_approved", "approved", "scheduled"],
      color: "var(--info)",
      filter: "scheduled",
    },
    { label: "Pagas", statuses: ["paid", "reconciled"], color: "var(--ok)", filter: "paid" },
  ];

export function FlowBar({ byStatus }: { byStatus: MetricsSummary["byStatus"] }) {
  const stages = STAGES.map((stage) => ({
    ...stage,
    count: stage.statuses.reduce((sum, status) => sum + (byStatus[status] ?? 0), 0),
  }));
  const total = stages.reduce((sum, stage) => sum + stage.count, 0) || 1;

  return (
    <section
      aria-labelledby="flow-title"
      className="rounded-lg border border-rule bg-sheet p-4 shadow-sheet"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="flow-title" className="font-semibold">
          Onde estão as notas
        </h2>
        <p className="tnum text-xs text-ink-3">{integer(total)} no total</p>
      </div>
      <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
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
              className="group inline-flex items-center gap-2 text-xs text-ink-2 hover:text-ink"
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
