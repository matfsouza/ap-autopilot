import { SearchIcon } from "@/components/brand/icons";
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
  { label: "Pagamento falhou", value: "payment_failed" },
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
                "press h-7 pointer-coarse:h-9 rounded-full px-3 text-[0.8125rem] transition-[background-color,color,scale] duration-100",
                active
                  ? "bg-pen-fill font-medium text-pen-ink"
                  : "text-ink-2 shadow-[inset_0_0_0_1px_var(--rule-strong)] hover:bg-well hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <label className="relative ml-auto w-full lg:w-80">
        <span className="sr-only">Buscar por fornecedor, CNPJ ou número</span>
        <SearchIcon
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
          className="h-8 w-full rounded-md bg-sheet pr-9 pointer-coarse:h-10 pl-8 text-sm shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-shadow duration-100 outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
        />
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 pointer-coarse:hidden">
          <Kbd>/</Kbd>
        </span>
      </label>
    </div>
  );
}
