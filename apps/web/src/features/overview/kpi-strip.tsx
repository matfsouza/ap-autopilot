import type { InvoiceSummary, MetricsSummary } from "@/api/types";
import { Skeleton } from "@/components/skeleton";
import { cn } from "@/lib/cn";
import { integer, money, percent, usd } from "@/lib/format";

interface Kpi {
  label: string;
  value: string;
  note: string;
  tone?: "stamp" | "ok";
}

function buildKpis(metrics: MetricsSummary, invoices: InvoiceSummary[]): Kpi[] {
  const today = metrics.last7Days.at(-1);
  const yesterday = metrics.last7Days.at(-2);
  const delta = (today?.received ?? 0) - (yesterday?.received ?? 0);
  const blockedValue = invoices
    .filter((invoice) => invoice.status === "blocked")
    .reduce((sum, invoice) => sum + invoice.totalCentavos, 0);
  return [
    {
      label: "Processadas hoje",
      value: integer(today?.received ?? 0),
      note:
        delta === 0
          ? "igual a ontem"
          : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} em relação a ontem`,
    },
    {
      label: "Aprovação automática",
      value: percent(metrics.autoApprovalRate),
      note: "das decididas nos últimos 7 dias",
      tone: "ok",
    },
    {
      label: "Fraudes barradas",
      value: integer(metrics.fraudBlocked),
      note: blockedValue ? `${money(blockedValue)} retidos` : "nenhuma em 7 dias",
      tone: "stamp",
    },
    {
      label: "Horas poupadas",
      value: `${metrics.hoursSaved.toLocaleString("pt-BR")} h`,
      note: `mediana de ${metrics.medianProcessingSeconds.toLocaleString("pt-BR")} s por nota`,
    },
    {
      label: "Custo de IA",
      value: usd(metrics.llmCostUsd),
      note: "só PDFs e imagens passam pelo modelo",
    },
  ];
}

interface KpiStripProps {
  metrics: MetricsSummary | undefined;
  invoices: InvoiceSummary[];
}

export function KpiStrip({ metrics, invoices }: KpiStripProps) {
  const kpis = metrics ? buildKpis(metrics, invoices) : null;
  return (
    <section
      aria-label="Indicadores"
      className="grid grid-cols-2 overflow-hidden rounded-lg border border-rule bg-sheet sm:grid-cols-3 xl:grid-cols-5"
    >
      {(kpis ?? Array.from({ length: 5 }, () => null)).map((kpi, index) => (
        <div
          key={kpi?.label ?? index}
          className="-mt-px -ml-px border-t border-l border-rule px-4 pt-3.5 pb-4 last:col-span-2 sm:last:col-span-1"
        >
          {kpi ? (
            <>
              <h2 className="text-xs font-medium text-ink-2">{kpi.label}</h2>
              <p className="mt-2 font-serif text-[2rem] leading-none font-medium tracking-[-0.01em] text-ink">
                <span
                  className={cn(
                    kpi.tone === "stamp" && "marker [--marker:var(--tag-red)]",
                    kpi.tone === "ok" && "marker [--marker:var(--tag-mint)]",
                  )}
                >
                  {kpi.value}
                </span>
              </p>
              <p className="mt-2 text-xs text-ink-3">{kpi.note}</p>
            </>
          ) : (
            <div className="space-y-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-3 w-32" />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
