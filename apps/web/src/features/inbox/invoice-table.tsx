import { useNavigate } from "@tanstack/react-router";
import { WarningIcon } from "@/components/brand/screen-icons";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { InvoiceSummary } from "@/api/types";
import { StatusPill } from "@/components/status-pill";
import { flagLabel } from "@/lib/checks";
import { cn } from "@/lib/cn";
import { cnpj, money, relative } from "@/lib/format";
import { DueLabel } from "./due-label";

const ROW_HEIGHT = 56;
const SETTLED = new Set(["paid", "reconciled", "rejected"]);
const FLASH_MS = 1600;

/** Ids whose status changed while this table was on screen, for a moment. */
function useStatusChanges(invoices: InvoiceSummary[]): Set<string> {
  const previous = useRef(new Map<string, string>());
  const timer = useRef<number | undefined>(undefined);
  const [changed, setChanged] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const ids = invoices
      .filter((invoice) => {
        const before = previous.current.get(invoice.id);
        return before !== undefined && before !== invoice.status;
      })
      .map((invoice) => invoice.id);
    for (const invoice of invoices) previous.current.set(invoice.id, invoice.status);
    if (ids.length === 0) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setChanged(new Set(ids));
      timer.current = window.setTimeout(() => setChanged(new Set()), FLASH_MS);
    }, 0);
  }, [invoices]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return changed;
}

export function InvoiceTable({ invoices }: { invoices: InvoiceSummary[] }) {
  const navigate = useNavigate();
  const body = useRef<HTMLTableSectionElement>(null);
  const [active, setActive] = useState(0);
  const [margin, setMargin] = useState(0);
  const justChanged = useStatusChanges(invoices);

  useLayoutEffect(() => {
    setMargin((body.current?.getBoundingClientRect().top ?? 0) + window.scrollY);
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: invoices.length,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    scrollMargin: margin,
  });

  const open = (invoice: InvoiceSummary | undefined) => {
    if (invoice) void navigate({ to: "/notas/$invoiceId", params: { invoiceId: invoice.id } });
  };

  const focusRow = (index: number) => {
    const next = Math.max(0, Math.min(invoices.length - 1, index));
    setActive(next);
    virtualizer.scrollToIndex(next, { align: "auto" });
    requestAnimationFrame(() =>
      body.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus(),
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowDown: active + 1,
      j: active + 1,
      ArrowUp: active - 1,
      k: active - 1,
      Home: 0,
      End: invoices.length - 1,
      PageDown: active + 10,
      PageUp: active - 10,
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      focusRow(target);
    } else if (event.key === "Enter") {
      event.preventDefault();
      open(invoices[active]);
    }
  };

  const items = virtualizer.getVirtualItems();
  const before = (items[0]?.start ?? margin) - margin;
  const after = virtualizer.getTotalSize() - ((items.at(-1)?.end ?? margin) - margin);

  return (
    <div className="overflow-x-auto rounded-lg border border-rule bg-sheet">
      <table
        className="w-full min-w-[56rem] border-collapse text-left"
        aria-rowcount={invoices.length + 1}
      >
        <caption className="sr-only">
          Notas fiscais. Use as setas ou J e K para navegar e Enter para abrir.
        </caption>
        <colgroup>
          <col className="w-[28%]" />
          <col className="w-[11%]" />
          <col className="w-[12%]" />
          <col className="w-[11%]" />
          <col className="w-[10%]" />
          <col className="w-[15%]" />
          <col className="w-[13%]" />
        </colgroup>
        <thead className="border-b border-rule text-xs text-ink-3">
          <tr aria-rowindex={1}>
            <th scope="col" className="py-2.5 pr-3 pl-4 font-medium">
              Fornecedor
            </th>
            <th scope="col" className="px-3 font-medium">
              Nota
            </th>
            <th scope="col" className="px-3 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="px-3 font-medium">
              Vencimento
            </th>
            <th scope="col" className="px-3 font-medium">
              Recebida
            </th>
            <th scope="col" className="px-3 font-medium">
              Situação
            </th>
            <th scope="col" className="pr-4 pl-3 font-medium">
              <span className="sr-only">Alertas</span>
            </th>
          </tr>
        </thead>
        <tbody ref={body} onKeyDown={onKeyDown}>
          {before > 0 ? <tr aria-hidden style={{ height: before }} /> : null}
          {items.map((item) => {
            const invoice = invoices[item.index];
            if (!invoice) return null;
            const alerts = invoice.flags.length;
            return (
              <tr
                key={invoice.id}
                data-index={item.index}
                aria-rowindex={item.index + 2}
                tabIndex={item.index === active ? 0 : -1}
                onClick={() => open(invoice)}
                onFocus={() => setActive(item.index)}
                className={cn(
                  justChanged.has(invoice.id) && "live-flash",
                  "cursor-pointer border-b border-rule transition-colors duration-100 last:border-b-0 hover:bg-well focus-visible:bg-pen-wash focus-visible:shadow-[inset_2px_0_0_var(--focus)] focus-visible:outline-none",
                )}
                style={{ height: ROW_HEIGHT }}
              >
                <td className="py-2 pr-3 pl-4">
                  <span className="block truncate font-medium text-ink">
                    {invoice.supplierName}
                  </span>
                  <span className="tnum block text-xs text-ink-3">
                    {cnpj(invoice.supplierCnpj)}
                  </span>
                </td>
                <td className="tnum px-3 whitespace-nowrap text-ink-2">{invoice.number}</td>
                <td className="tnum px-3 text-right font-medium whitespace-nowrap">
                  {money(invoice.totalCentavos)}
                </td>
                <td className="px-3 whitespace-nowrap">
                  <DueLabel due={invoice.dueDate} settled={SETTLED.has(invoice.status)} />
                </td>
                <td className="px-3 whitespace-nowrap text-ink-2">
                  <time dateTime={invoice.receivedAt}>{relative(invoice.receivedAt)}</time>
                </td>
                <td className="px-3">
                  <StatusPill status={invoice.status} />
                </td>
                <td className="pr-4 pl-3">
                  {alerts ? (
                    <span
                      title={invoice.flags.map(flagLabel).join(", ")}
                      className={cn(
                        "inline-flex max-w-full items-center gap-1 truncate text-xs font-medium",
                        invoice.status === "blocked" ? "text-stamp" : "text-warn",
                      )}
                    >
                      <WarningIcon size={14} aria-hidden />
                      <span className="sr-only">Alertas: </span>
                      {invoice.flags.map(flagLabel)[0]}
                      {alerts > 1 ? ` +${alerts - 1}` : null}
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
          {after > 0 ? <tr aria-hidden style={{ height: after }} /> : null}
        </tbody>
      </table>
    </div>
  );
}
