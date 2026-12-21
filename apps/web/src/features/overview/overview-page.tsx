import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { invoiceListQuery, metricsQuery } from "@/api/queries";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/skeleton";
import { useMe } from "@/features/auth/session";
import { ActivityFeed } from "./activity-feed";
import { AttentionList } from "./attention-list";
import { FlowBar } from "./flow-bar";
import { KpiStrip } from "./kpi-strip";
import { WeekChart } from "./week-chart";

const longDate = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "America/Sao_Paulo",
});

function greeting(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", { hour: "numeric", timeZone: "America/Sao_Paulo" }).format(
      now,
    ),
  );
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

export function OverviewPage() {
  const me = useMe();
  const metrics = useQuery(metricsQuery);
  const list = useQuery(invoiceListQuery({}));
  const invoices = list.data?.items ?? [];
  const now = new Date();

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${me.name.split(" ")[0] ?? me.name}`}
        description={`${longDate.format(now)}. Aqui está o que entrou e o que ainda depende de alguém.`}
        actions={
          <Link
            to="/notas"
            className="press inline-flex h-8 items-center rounded-md bg-pen-fill px-3 font-medium text-pen-ink transition-[background-color,scale] duration-100 hover:bg-pen-fill-hover"
          >
            Abrir notas
          </Link>
        }
      />

      <div className="space-y-4">
        <KpiStrip metrics={metrics.data} invoices={invoices} />
        {metrics.data ? (
          <FlowBar byStatus={metrics.data.byStatus} />
        ) : (
          <Skeleton className="h-24 w-full" />
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            {metrics.data ? (
              <WeekChart days={metrics.data.last7Days} />
            ) : (
              <Skeleton className="h-64 w-full" />
            )}
            {metrics.data ? <AttentionList byStatus={metrics.data.byStatus} /> : null}
          </div>
          <ActivityFeed invoices={invoices} />
        </div>
      </div>
    </>
  );
}
