import { Link } from "@tanstack/react-router";
import { CheckCircleIcon, UploadIcon } from "@/components/brand/icons";
import { DownloadSimple, WarningCircle, X } from "@/components/icons";
import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/button";
import { cn } from "@/lib/cn";
import { IS_DEMO } from "@/lib/env";
import { ACCEPT, downloadSampleNfe, demoReading, useUploads, type UploadItem } from "./upload";

function sizeLabel(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

const DEMO_RECEIVED = {
  xml: "Recebida. A leitura começa em instantes.",
  pdf: "Recebida. Se o PDF tiver texto, a chave de acesso é lida de verdade.",
  simulated: "Recebida. Na demo, a leitura de foto é simulada.",
};

function UploadRow({ item, onDismiss }: { item: UploadItem; onDismiss: () => void }) {
  const { state } = item;
  return (
    <li className="feed-item flex items-center gap-3 px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{item.name}</span>
          <span className="shrink-0 text-xs text-ink-3">{sizeLabel(item.size)}</span>
        </span>
        {state.phase === "uploading" ? (
          <span
            role="progressbar"
            aria-label={`Enviando ${item.name}`}
            aria-valuenow={Math.round(state.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 block h-1 overflow-hidden rounded-full bg-well"
          >
            <span
              className="block h-full origin-left rounded-full bg-ink transition-transform duration-200 ease-out"
              style={{ transform: `scaleX(${Math.max(0.04, state.progress)})` }}
            />
          </span>
        ) : state.phase === "error" ? (
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-stamp">
            <WarningCircle size={13} aria-hidden />
            {state.message}
          </span>
        ) : (
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ok">
            <CheckCircleIcon size={13} aria-hidden />
            {IS_DEMO
              ? DEMO_RECEIVED[demoReading(item.name)]
              : "Recebida. A leitura começa em instantes."}{" "}
            <Link
              to="/notas/$invoiceId"
              params={{ invoiceId: state.result.id }}
              className="font-medium underline"
            >
              Acompanhar
            </Link>
          </span>
        )}
      </span>
      {state.phase !== "uploading" ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Remover ${item.name} da lista`}
          className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-well hover:text-ink"
        >
          <X size={14} aria-hidden />
        </button>
      ) : null}
    </li>
  );
}

export function Dropzone() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { items, upload, dismiss } = useUploads();

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    upload(event.dataTransfer.files);
  };

  return (
    <section aria-label="Enviar notas" className="space-y-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "relative flex flex-wrap items-center gap-4 rounded-lg border border-dashed px-4 py-3.5 transition-[border-color,background-color] duration-100",
          over ? "border-pen bg-pen-wash" : "border-rule-strong bg-sheet/60",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-md bg-tag-yellow text-tag-yellow-fg transition-transform duration-150 ease-out",
            over && "-translate-y-0.5",
          )}
        >
          <UploadIcon size={18} />
        </span>
        <div className="min-w-0 flex-[1_1_min(14rem,65%)]">
          <p className="font-medium">Arraste XML, PDF ou fotos de boletos para cá</p>
          <p className="text-xs text-ink-3">
            {IS_DEMO
              ? "Até 10 MB por arquivo. O XML da NF-e e o DANFE em PDF com texto são lidos de verdade, aqui no navegador. Foto e PDF escaneado têm a leitura simulada."
              : "Até 10 MB por arquivo. XML de NF-e é lido na hora; PDF e imagem passam pelo modelo."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="press h-8 grow rounded-md px-3 text-sm sm:grow-0 pointer-coarse:h-10 font-medium shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-[background-color,scale] duration-100 hover:bg-well"
        >
          Escolher arquivos
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            if (event.target.files) upload(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      {IS_DEMO ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-ink-2">
          <p>
            <span className="font-medium text-ink">Como testar:</span> baixe um XML de exemplo,
            envie aqui e acompanhe a nota passar pelas checagens até o pagamento. Serve também o XML
            de uma nota sua.
          </p>
          <span className="-ml-2 flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={() => void downloadSampleNfe()}>
              <DownloadSimple size={14} aria-hidden />
              Baixar XML de exemplo
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void downloadSampleNfe("novo")}>
              <DownloadSimple size={14} aria-hidden />
              De um fornecedor novo
            </Button>
          </span>
        </div>
      ) : null}
      {items.length ? (
        <ul
          aria-live="polite"
          className="divide-y divide-rule rounded-lg border border-rule bg-sheet"
        >
          {items.map((item) => (
            <UploadRow key={item.key} item={item} onDismiss={() => dismiss(item.key)} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
