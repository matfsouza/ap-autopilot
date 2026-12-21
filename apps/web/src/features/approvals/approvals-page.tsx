import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { invoiceListQuery } from "@/api/queries";
import type { InvoiceSummary } from "@/api/types";
import { WaitingApprovalArt } from "@/components/brand/art";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/skeleton";
import { useMe } from "@/features/auth/session";
import { money } from "@/lib/format";
import { ApprovalCard, type Outcome } from "./approval-card";

interface Decided {
  invoice: InvoiceSummary;
  outcome: Outcome;
}

function byDueDate(a: InvoiceSummary, b: InvoiceSummary) {
  return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
}

export function ApprovalsPage() {
  const me = useMe();
  const { data, isPending } = useQuery(invoiceListQuery({ status: "pending_approval" }));
  // A decided card stays in place with its stamp until the page is left.
  const [decided, setDecided] = useState<Map<string, Decided>>(new Map());

  const queue = useMemo(() => {
    const live = data?.items ?? [];
    const liveIds = new Set(live.map((invoice) => invoice.id));
    const gone = [...decided.values()]
      .filter((entry) => !liveIds.has(entry.invoice.id))
      .map((entry) => entry.invoice);
    return [...live, ...gone].sort(byDueDate);
  }, [data, decided]);

  const onDecided = (invoice: InvoiceSummary, outcome: Outcome) =>
    setDecided((prev) => new Map(prev).set(invoice.id, { invoice, outcome }));

  const pending = data?.items ?? [];
  const total = pending.reduce((sum, invoice) => sum + invoice.totalCentavos, 0);
  const mine = pending.filter((invoice) => invoice.totalCentavos <= me.approvalLimitCentavos);

  if (me.role === "analyst") {
    return (
      <>
        <PageHeader title="Aprovações" />
        <div className="rounded-lg border border-rule bg-sheet p-6">
          <p className="font-medium">Aprovar fica com gestão e diretoria.</p>
          <p className="mt-1 max-w-prose text-ink-2">
            Como analista, você corrige campos e resolve alertas em{" "}
            <Link to="/notas" search={{ status: "needs_review" }} className="text-pen underline">
              notas em revisão
            </Link>
            . Entre como Bruno ou Carla para ver esta fila.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Aprovações"
        description={
          isPending
            ? "Carregando a fila…"
            : `${pending.length} notas somando ${money(total)}. ${mine.length} dentro da sua alçada.`
        }
      />
      {isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : queue.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-rule bg-sheet px-6 py-14 text-center">
          <WaitingApprovalArt />
          <p className="mt-4 font-serif text-lg font-medium">Fila vazia</p>
          <p className="mt-1 text-ink-2">
            Notas acima de R$ 5.000,00 que passam nas checagens aparecem aqui.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {queue.map((invoice) => (
            <ApprovalCard
              key={invoice.id}
              invoice={invoice}
              me={me}
              outcome={decided.get(invoice.id)?.outcome ?? null}
              onDecided={(outcome) => onDecided(invoice, outcome)}
            />
          ))}
        </ul>
      )}
    </>
  );
}
