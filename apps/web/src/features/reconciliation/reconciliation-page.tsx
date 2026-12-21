import { useQuery } from "@tanstack/react-query";
import { UploadIcon } from "@/components/brand/icons";
import { DownloadSimple } from "@/components/icons";
import { useRef, useState, type DragEvent } from "react";
import { ApiError } from "@/api/client";
import { reconciliationsQuery } from "@/api/queries";
import { Button } from "@/components/button";
import { UploadArt } from "@/components/brand/art";
import { PageHeader } from "@/components/page-header";
import { IS_DEMO } from "@/lib/env";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import { ResultView } from "./result-view";
import { downloadSample, useReconcile, validateStatement } from "./use-reconcile";

export function ReconciliationPage() {
  const reconcile = useReconcile();
  const history = useQuery(reconciliationsQuery);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);

  const send = (file: File | undefined) => {
    if (!file) return;
    const problem = validateStatement(file);
    setInvalid(problem);
    if (!problem) reconcile.mutate(file);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    send(event.dataTransfer.files[0]);
  };

  const error =
    invalid ??
    (reconcile.error instanceof ApiError
      ? `${reconcile.error.title}. ${reconcile.error.detail ?? ""}`
      : reconcile.error
        ? "Não foi possível ler o extrato."
        : null);

  return (
    <>
      <PageHeader
        title="Conciliação"
        description="Envie o extrato do banco. Cada débito é casado com uma nota paga pelo valor exato e pela data."
      />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-wrap items-center gap-4 rounded-lg border border-dashed px-4 py-3.5 transition-[border-color,background-color] duration-100",
              over ? "border-pen bg-pen-wash" : "border-rule-strong bg-sheet/60",
            )}
          >
            <span className="grid size-9 place-items-center rounded-md bg-tag-yellow text-tag-yellow-fg">
              <UploadIcon size={18} aria-hidden />
            </span>
            <div className="min-w-0 flex-[1_1_min(14rem,65%)]">
              <p className="font-medium">Arraste o extrato OFX aqui</p>
              <p className="text-xs text-ink-3">
                Todo banco brasileiro exporta OFX. Só os débitos entram na conciliação.
              </p>
            </div>
            {IS_DEMO ? (
              <Button variant="ghost" size="sm" onClick={() => void downloadSample()}>
                <DownloadSimple size={14} aria-hidden />
                Baixar extrato de exemplo
              </Button>
            ) : null}
            <Button busy={reconcile.isPending} onClick={() => input.current?.click()}>
              Escolher extrato
            </Button>
            <input
              ref={input}
              type="file"
              accept=".ofx"
              className="sr-only"
              tabIndex={-1}
              aria-label="Extrato OFX"
              onChange={(event) => {
                send(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-stamp">
              {error}
            </p>
          ) : null}
          {reconcile.data ? (
            <ResultView result={reconcile.data} />
          ) : (
            <div className="flex flex-col items-center gap-4 rounded-lg border border-rule bg-sheet px-6 py-10 text-center text-ink-2">
              <UploadArt />
              <p className="max-w-md">
                {IS_DEMO
                  ? "Baixe o extrato de exemplo e envie de volta: ele traz pagamentos reais da demonstração e um PIX sem nota."
                  : "O resultado da conciliação aparece aqui."}
              </p>
            </div>
          )}
        </div>

        <aside className="rounded-lg border border-rule bg-sheet">
          <h2 className="border-b border-rule px-4 py-3 font-semibold">Extratos enviados</h2>
          {history.data?.length ? (
            <ol className="divide-y divide-rule">
              {history.data.map((entry) => (
                <li key={entry.id} className="px-4 py-2.5">
                  <p className="truncate font-mono text-[0.8125rem]">{entry.fileName}</p>
                  <p className="tnum text-xs text-ink-3">
                    {dateTime(entry.uploadedAt)} · {entry.matched} ok
                    {entry.ambiguous ? ` · ${entry.ambiguous} ambíguos` : ""}
                    {entry.unmatched ? ` · ${entry.unmatched} sem nota` : ""}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-4 py-3 text-sm text-ink-3">Nenhum extrato ainda.</p>
          )}
        </aside>
      </div>
    </>
  );
}
