import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useCallback } from "react";
import { invoiceListQuery } from "@/api/queries";
import type { InvoiceStatus } from "@/api/types";
import { EmptyInboxArt } from "@/components/brand/art";
import { Button } from "@/components/button";
import { Hint } from "@/components/hint";
import { Kbd } from "@/components/kbd";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/skeleton";
import { Dropzone } from "@/features/upload/dropzone";
import { IS_DEMO } from "@/lib/env";
import { integer } from "@/lib/format";
import { Filters } from "./filters";
import { InboxSummaryStrip } from "./inbox-summary";
import { InvoiceTable } from "./invoice-table";

const route = getRouteApi("/app/notas");

export function InboxPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data, isPending, isFetching } = useQuery(invoiceListQuery(search));
  const all = useQuery(invoiceListQuery({}));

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
        <Hint id="inbox">
          Os números do resumo filtram a lista: clique de novo para ver todas.{" "}
          <span className="pointer-coarse:hidden">
            Aperte <Kbd>/</Kbd> para buscar e <Kbd>?</Kbd> para ver os atalhos.
          </span>
        </Hint>
        <InboxSummaryStrip invoices={all.data?.items} status={search.status} onStatus={setStatus} />
        {IS_DEMO ? (
          <Hint id="demo-reading" label="Sobre a demo">
            Isto é uma demo: roda inteira no seu navegador, os dados ficam só nesta aba e somem ao
            recarregar, e nenhum dinheiro se move. O XML da NF-e, e a chave de acesso de um DANFE em
            PDF, são lidos de verdade e passam pelas mesmas regras do sistema. Ler foto ou PDF
            escaneado pede uma IA, um serviço pago que roda à parte no sistema completo; aqui essa
            etapa é simulada.
          </Hint>
        ) : null}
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
          <div className="flex flex-col items-center rounded-lg border border-rule bg-sheet px-6 py-14 text-center">
            <EmptyInboxArt />
            <p className="mt-4 font-serif text-lg font-medium">Nenhuma nota com esses filtros</p>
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
