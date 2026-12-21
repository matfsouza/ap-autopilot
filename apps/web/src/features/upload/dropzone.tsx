import { Link } from "@tanstack/react-router";
import { UploadIcon } from "@/components/brand/screen-icons";
import { WarningCircle, X } from "@/components/icons";
import { CheckCircle } from "@/components/icons/shell";
import { useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { ACCEPT, useUploads, type UploadItem } from "./upload";

function sizeLabel(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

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
            <CheckCircle size={13} aria-hidden />
            Recebida. A leitura começa em instantes.{" "}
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
          "relative flex items-center gap-4 rounded-lg border border-dashed px-4 py-3.5 transition-[border-color,background-color] duration-100",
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
        <div className="min-w-0 flex-1">
          <p className="font-medium">Arraste XML, PDF ou fotos de boletos para cá</p>
          <p className="text-xs text-ink-3">
            Até 10 MB por arquivo. XML de NF-e é lido na hora; PDF e imagem passam pelo modelo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="press h-8 shrink-0 rounded-md px-3 text-sm font-medium shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-[background-color,scale] duration-100 hover:bg-well"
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
