import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { FunnelSimpleX } from "@/components/icons";
import { useCallback } from "react";
import { invoiceListQuery } from "@/api/queries";
import type { InvoiceStatus } from "@/api/types";
import { Button } from "@/components/button";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/skeleton";
import { Dropzone } from "@/features/upload/dropzone";
import { integer } from "@/lib/format";
import { Filters } from "./filters";
import { InvoiceTable } from "./invoice-table";

const route = getRouteApi("/app/notas");

export function InboxPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data, isPending, isFetching } = useQuery(invoiceListQuery(search));

  const setStatus = useCallback(
    (status: InvoiceStatus | undefined) =>
      void navigate({
        search: ({ q }) => ({ ...(q ? { q } : {}), ...(status ? { status } : {}) }),
        replace: true,
      }),
    [navigate],
  );
  const setQuery = useCallback(
    (q: string) =>
      void navigate({
        search: ({ status }) => ({ ...(status ? { status } : {}), ...(q ? { q } : {}) }),
        replace: true,
      }),
    [navigate],
  );

  const count = data?.items.length ?? 0;

  return (
    <>
      <PageHeader
        title="Notas"
        description="Tudo o que chegou por e-mail ou upload, com a situação de cada nota em tempo real."
      />
      <div className="space-y-4">
        <Dropzone />
        <Filters status={search.status} q={search.q} onStatus={setStatus} onSearch={setQuery} />
        <p className="tnum text-xs text-ink-3" aria-live="polite">
          {isPending ? "Carregando notas…" : `${integer(count)} ${count === 1 ? "nota" : "notas"}`}
          {isFetching && !isPending ? " · atualizando" : null}
        </p>
        {isPending ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : count === 0 ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-rule-strong px-6 py-14 text-center">
            <FunnelSimpleX size={22} aria-hidden className="text-ink-3" />
            <p className="mt-3 font-medium">Nenhuma nota com esses filtros</p>
            <p className="mt-1 max-w-sm text-ink-2">
              Busque pelo nome do fornecedor, pelo CNPJ (só números servem) ou pelo número da nota.
            </p>
            <Button
              className="mt-4"
              size="sm"
              onClick={() => void navigate({ search: {}, replace: true })}
            >
              Limpar filtros
            </Button>
          </div>
        ) : (
          <InvoiceTable
            key={`${search.status ?? ""}:${search.q ?? ""}`}
            invoices={data?.items ?? []}
          />
        )}
      </div>
    </>
  );
}
