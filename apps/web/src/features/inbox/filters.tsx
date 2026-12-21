import { MagnifyingGlass } from "@/components/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import type { InvoiceStatus } from "@/api/types";
import { Kbd } from "@/components/kbd";
import { cn } from "@/lib/cn";
import { useHotkey } from "@/lib/use-hotkey";

export const STATUS_FILTERS: { label: string; value: InvoiceStatus | undefined }[] = [
  { label: "Todas", value: undefined },
  { label: "Em revisão", value: "needs_review" },
  { label: "Bloqueadas", value: "blocked" },
  { label: "Aguardando aprovação", value: "pending_approval" },
  { label: "Agendadas", value: "scheduled" },
  { label: "Pagas", value: "paid" },
  { label: "Conciliadas", value: "reconciled" },
];

interface FiltersProps {
  status: InvoiceStatus | undefined;
  q: string | undefined;
  onStatus: (status: InvoiceStatus | undefined) => void;
  onSearch: (q: string) => void;
}

export function Filters({ status, q, onStatus, onSearch }: FiltersProps) {
  const [text, setText] = useState(q ?? "");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (text.trim() !== (q ?? "")) onSearch(text.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, q, onSearch]);

  useHotkey(
    "/",
    useCallback((event: KeyboardEvent) => {
      event.preventDefault();
      input.current?.focus();
    }, []),
  );

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Filtrar por situação" className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((option) => {
          const active = option.value === status;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={active}
              onClick={() => onStatus(option.value)}
              className={cn(
                "press h-7 rounded-full border px-3 text-xs font-medium transition-colors duration-150",
                active
                  ? "border-ink bg-ink text-paper"
                  : "border-rule-strong bg-sheet text-ink-2 hover:border-ink-3 hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <label className="relative ml-auto w-full sm:w-72">
        <span className="sr-only">Buscar por fornecedor, CNPJ ou número</span>
        <MagnifyingGlass
          size={15}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
        />
        <input
          ref={input}
          type="search"
          value={text}
          maxLength={120}
          onChange={(event) => setText(event.target.value)}
          placeholder="Fornecedor, CNPJ ou nº da nota"
          className="h-8 w-full rounded-md border border-rule-strong bg-sheet pr-9 pl-8 text-sm outline-none placeholder:text-ink-3 focus:border-pen"
        />
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">
          <Kbd>/</Kbd>
        </span>
      </label>
    </div>
  );
}
