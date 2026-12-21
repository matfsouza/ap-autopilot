import { Check, PencilSimple, X } from "@/components/icons";
import { useState, type FormEvent } from "react";
import { ApiError } from "@/api/client";
import type { ExtractedField, InvoiceDetail } from "@/api/types";
import { cn } from "@/lib/cn";
import { displayValue, EDITABLE, fieldLabel, SOURCE_LABEL } from "./field-meta";
import { useCorrectField } from "./mutations";

function ConfidenceBar({ value }: { value: number }) {
  const tone = value >= 0.9 ? "bg-ok" : value >= 0.75 ? "bg-warn" : "bg-stamp";
  return (
    <span className="flex items-center gap-2">
      <span
        role="meter"
        aria-label="Confiança"
        aria-valuenow={Math.round(value * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="block h-1.5 w-16 overflow-hidden rounded-full bg-well"
      >
        <span
          className={cn("confidence-fill block h-full origin-left rounded-full", tone)}
          style={{ transform: `scaleX(${value})` }}
        />
      </span>
      <span className="tnum w-8 text-right text-xs text-ink-3">{Math.round(value * 100)}%</span>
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
        className="h-7 min-w-0 flex-1 rounded border border-rule-strong bg-sheet px-2 font-mono text-[0.8125rem] outline-none focus:border-pen"
      />
      <button
        type="submit"
        aria-label="Salvar correção"
        disabled={correct.isPending || !value.trim()}
        className="grid size-7 place-items-center rounded bg-pen-fill text-pen-ink disabled:opacity-50"
      >
        <Check size={14} aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Cancelar"
        onClick={onDone}
        className="grid size-7 place-items-center rounded text-ink-3 hover:bg-well"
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
      <section className="rounded-lg border border-rule bg-sheet p-4 shadow-sheet">
        <h2 className="font-semibold">Campos extraídos</h2>
        <p className="mt-2 text-ink-2">A leitura do documento ainda está em andamento.</p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="fields-title"
      className="rounded-lg border border-rule bg-sheet shadow-sheet"
    >
      <div className="flex items-baseline justify-between border-b border-rule px-4 py-3">
        <h2 id="fields-title" className="font-semibold">
          Campos extraídos
        </h2>
        <span className="text-xs text-ink-3">passe o mouse para ver no documento</span>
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
                "grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-4 py-2.5 outline-none focus-visible:bg-pen-wash sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]",
                low && "bg-stamp-wash/50",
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
                        "truncate",
                        ["supplierCnpj", "linhaDigitavel", "number"].includes(field.name)
                          ? "font-mono text-[0.8125rem]"
                          : "font-medium",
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
                        className="grid size-6 shrink-0 place-items-center rounded text-ink-3 hover:bg-well hover:text-ink"
                      >
                        <PencilSimple size={12} aria-hidden />
                      </button>
                    ) : null}
                  </span>
                )}
              </dd>
              <dd className="col-start-2 flex items-center gap-3 sm:col-start-auto">
                <ConfidenceBar value={field.confidence} />
                <span
                  className={cn(
                    "w-12 rounded px-1.5 py-0.5 text-center text-[0.625rem] font-semibold tracking-[0.04em] uppercase",
                    field.source === "human" ? "bg-tag-sky text-tag-sky-fg" : "bg-well text-ink-2",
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
