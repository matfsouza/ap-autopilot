import { Check, PencilSimple, X } from "@/components/icons";
import { useState, type FormEvent } from "react";
import { ApiError } from "@/api/client";
import type { ExtractedField, InvoiceDetail } from "@/api/types";
import { cn } from "@/lib/cn";
import { displayValue, EDITABLE, fieldLabel, SOURCE_LABEL } from "./field-meta";
import { useCorrectField } from "./mutations";

function ConfidenceBar({ value }: { value: number }) {
  const tone =
    value >= 0.9 ? "bg-tag-mint-dot" : value >= 0.75 ? "bg-tag-peach-dot" : "bg-tag-red-dot";
  return (
    <span className="flex max-w-[6.5rem] min-w-0 flex-1 items-center gap-2 sm:flex-none">
      <span
        role="meter"
        aria-label="Confiança"
        aria-valuenow={Math.round(value * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="block h-1.5 w-16 min-w-3 shrink overflow-hidden rounded-full bg-well"
      >
        <span
          className={cn("confidence-fill block h-full origin-left rounded-full", tone)}
          style={{ transform: `scaleX(${value})` }}
        />
      </span>
      <span className="tnum w-8 shrink-0 text-right text-xs text-ink-3">
        {Math.round(value * 100)}%
      </span>
    </span>
  );
}

function EditForm({
  invoiceId,
  field,
  onDone,
}: {
  invoiceId: string;
  field: ExtractedField;
  onDone: () => void;
}) {
  const correct = useCorrectField(invoiceId);
  const initial = typeof field.value === "string" ? field.value : String(field.value ?? "");
  const [value, setValue] = useState(initial);
  const isDate = field.name === "dueDate";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    correct.mutate({ field: field.name, value: value.trim() }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input
        autoFocus
        type={isDate ? "date" : "text"}
        value={value}
        maxLength={80}
        onChange={(event) => setValue(event.target.value)}
        aria-label={`Novo valor para ${fieldLabel(field.name)}`}
        className="h-7 min-w-0 flex-1 rounded-md bg-sheet px-2 text-[0.8125rem] shadow-[inset_0_0_0_1px_var(--rule-strong)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
      />
      <button
        type="submit"
        aria-label="Salvar correção"
        disabled={correct.isPending || !value.trim()}
        className="press grid size-7 place-items-center rounded-md bg-pen-fill text-pen-ink transition-[background-color,scale] duration-100 hover:bg-pen-fill-hover disabled:opacity-40"
      >
        <Check size={14} aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Cancelar"
        onClick={onDone}
        className="grid size-7 place-items-center rounded-md text-ink-3 transition-colors duration-100 hover:bg-well hover:text-ink"
      >
        <X size={14} aria-hidden />
      </button>
      {correct.error ? (
        <p role="alert" className="w-full text-xs text-stamp">
          {correct.error instanceof ApiError
            ? (correct.error.detail ?? correct.error.title)
            : "Não foi possível salvar."}
        </p>
      ) : null}
    </form>
  );
}

interface FieldsPanelProps {
  invoice: InvoiceDetail;
  canEdit: boolean;
  onHighlight: (name: string | null) => void;
}

export function FieldsPanel({ invoice, canEdit, onHighlight }: FieldsPanelProps) {
  const [editing, setEditing] = useState<string | null>(null);

  if (invoice.fields.length === 0) {
    return (
      <section className="rounded-lg border border-rule bg-sheet p-4">
        <h2 className="font-semibold">Campos extraídos</h2>
        <p className="mt-2 text-ink-2">A leitura do documento ainda está em andamento.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="fields-title" className="rounded-lg border border-rule bg-sheet">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-rule px-4 py-3">
        <h2 id="fields-title" className="font-semibold">
          Campos extraídos
        </h2>
        <span className="text-xs text-ink-3">
          <span className="pointer-coarse:hidden">passe o mouse para ver no documento</span>
          <span className="hidden pointer-coarse:inline">toque para ver no documento</span>
        </span>
      </div>
      <dl className="divide-y divide-rule" onMouseLeave={() => onHighlight(null)}>
        {invoice.fields.map((field) => {
          const low = field.confidence < 0.75;
          return (
            <div
              key={field.name}
              tabIndex={0}
              onMouseEnter={() => onHighlight(field.name)}
              onFocus={() => onHighlight(field.name)}
              onBlur={() => onHighlight(null)}
              className={cn(
                "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3 gap-y-1 px-4 py-2.5 outline-none focus-visible:bg-pen-wash sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]",
                low && "bg-tag-red/40",
              )}
            >
              <dt className="text-xs font-medium text-ink-2">{fieldLabel(field.name)}</dt>
              <dd className="min-w-0">
                {editing === field.name ? (
                  <EditForm invoiceId={invoice.id} field={field} onDone={() => setEditing(null)} />
                ) : (
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "min-w-0 wrap-break-word sm:truncate",
                        field.name === "linhaDigitavel" || field.name === "chaveAcesso"
                          ? "font-mono text-[0.8125rem]"
                          : "tnum font-medium",
                      )}
                      title={field.evidence ?? undefined}
                    >
                      {displayValue(field)}
                    </span>
                    {canEdit && EDITABLE.has(field.name) ? (
                      <button
                        type="button"
                        onClick={() => setEditing(field.name)}
                        aria-label={`Corrigir ${fieldLabel(field.name)}`}
                        className="grid size-6 shrink-0 place-items-center pointer-coarse:size-9 rounded-md text-ink-3 transition-colors duration-100 hover:bg-well hover:text-ink"
                      >
                        <PencilSimple size={12} aria-hidden />
                      </button>
                    ) : null}
                  </span>
                )}
              </dd>
              <dd className="col-start-2 flex min-w-0 items-center gap-2 sm:gap-3 sm:col-start-auto">
                <ConfidenceBar value={field.confidence} />
                <span
                  className={cn(
                    "w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-2xs font-medium",
                    field.source === "human"
                      ? "bg-tag-sky text-tag-sky-fg"
                      : "bg-tag-gray text-tag-gray-fg",
                  )}
                >
                  {SOURCE_LABEL[field.source]}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
