import { useNavigate } from "@tanstack/react-router";
import { WarningIcon } from "@/components/brand/icons";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { InvoiceSummary } from "@/api/types";
import { StatusPill } from "@/components/status-pill";
import { flagLabel } from "@/lib/checks";
import { cn } from "@/lib/cn";
import { cnpj, date, money, relative } from "@/lib/format";
import { DueLabel } from "./due-label";

const ROW_HEIGHT = 56;
const SETTLED = new Set(["paid", "reconciled", "rejected"]);
const FLASH_MS = 1600;

// Columns appear as the table itself gets wider, whatever the device. What is
// hidden moves under the supplier or the amount, except the arrival time, which
// the invoice page shows.
const FROM_NARROW = "hidden @[20rem]:table-cell";
const FROM_MEDIUM = "hidden @3xl:table-cell";
const FROM_WIDE = "hidden @4xl:table-cell";
const FROM_FULL = "hidden @[64rem]:table-cell";

function Alerts({ invoice }: { invoice: InvoiceSummary }) {
  const labels = invoice.flags.map(flagLabel);
  return (
    <span
      title={labels.join(", ")}
      className={cn(
        "flex min-w-0 items-start gap-1 text-xs font-medium",
        invoice.status === "blocked" ? "text-stamp" : "text-warn",
      )}
    >
      <WarningIcon size={14} aria-hidden className="mt-px shrink-0" />
      <span className="sr-only">Alertas: </span>
      <span className="min-w-0">
        {labels[0]}
        {labels.length > 1 ? ` +${labels.length - 1}` : null}
      </span>
    </span>
  );
}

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

  // Rotating the device, uploading or dismissing a hint all move the table down the page.
  useLayoutEffect(() => {
    const measure = () =>
      setMargin(Math.round((body.current?.getBoundingClientRect().top ?? 0) + window.scrollY));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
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
    <div className="@container relative overflow-hidden rounded-lg border border-rule bg-sheet">
      <table
        className="w-full table-fixed border-collapse text-left"
        aria-rowcount={invoices.length + 1}
      >
        <caption className="sr-only">
          Notas fiscais. Use as setas ou J e K para navegar e Enter para abrir.
        </caption>
        <thead className="border-b border-rule text-xs text-ink-3">
          <tr aria-rowindex={1}>
            <th scope="col" className="py-2.5 pr-3 pl-4 font-medium">
              Fornecedor
            </th>
            <th scope="col" className={cn("w-[7.25rem] px-3 font-medium", FROM_MEDIUM)}>
              Nota
            </th>
            <th
              scope="col"
              className={cn(
                "w-[11rem] pr-4 pl-3 text-right font-medium @3xl:w-[7.75rem] @3xl:pr-3",
                FROM_NARROW,
              )}
            >
              Valor
            </th>
            <th scope="col" className={cn("w-[7rem] px-3 font-medium", FROM_MEDIUM)}>
              Vencimento
            </th>
            <th scope="col" className={cn("w-[6.25rem] px-3 font-medium", FROM_FULL)}>
              Recebida
            </th>
            <th scope="col" className={cn("w-[10.75rem] px-3 font-medium", FROM_MEDIUM)}>
              Situação
            </th>
            <th scope="col" className={cn("w-[9rem] pr-4 pl-3 font-medium", FROM_WIDE)}>
              <span className="sr-only">Alertas</span>
            </th>
          </tr>
        </thead>
        <tbody ref={body} onKeyDown={onKeyDown}>
          {before > 0 ? <tr aria-hidden style={{ height: before }} /> : null}
          {items.map((item) => {
            const invoice = invoices[item.index];
            if (!invoice) return null;
            const alerts = invoice.flags.length ? <Alerts invoice={invoice} /> : null;
            return (
              <tr
                key={invoice.id}
                ref={virtualizer.measureElement}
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
                  <span className="block font-medium wrap-break-word text-ink">
                    {invoice.supplierName}
                  </span>
                  <span className="tnum hidden truncate text-xs text-ink-3 @3xl:block">
                    {cnpj(invoice.supplierCnpj)}
                  </span>
                  <span className="tnum flex flex-wrap gap-x-1.5 text-xs text-ink-3 @3xl:hidden">
                    <span className="whitespace-nowrap">NF {invoice.number}</span>
                    {invoice.dueDate ? (
                      <span className="whitespace-nowrap">vence {date(invoice.dueDate)}</span>
                    ) : null}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 @[20rem]:hidden">
                    <span className="tnum font-medium">{money(invoice.totalCentavos)}</span>
                    <StatusPill status={invoice.status} />
                  </span>
                  {alerts ? <span className="mt-0.5 block @4xl:hidden">{alerts}</span> : null}
                </td>
                <td className={cn("tnum px-3 whitespace-nowrap text-ink-2", FROM_MEDIUM)}>
                  {invoice.number}
                </td>
                <td
                  className={cn(
                    "tnum py-2 pr-4 pl-3 text-right font-medium whitespace-nowrap @3xl:pr-3",
                    FROM_NARROW,
                  )}
                >
                  {money(invoice.totalCentavos)}
                  <span className="mt-1 block @3xl:hidden">
                    <StatusPill status={invoice.status} />
                  </span>
                </td>
                <td className={cn("px-3 whitespace-nowrap", FROM_MEDIUM)}>
                  <DueLabel due={invoice.dueDate} settled={SETTLED.has(invoice.status)} />
                </td>
                <td className={cn("px-3 whitespace-nowrap text-ink-2", FROM_FULL)}>
                  <time dateTime={invoice.receivedAt}>{relative(invoice.receivedAt)}</time>
                </td>
                <td className={cn("px-3", FROM_MEDIUM)}>
                  <StatusPill status={invoice.status} />
                </td>
                <td className={cn("pr-4 pl-3", FROM_WIDE)}>{alerts}</td>
              </tr>
            );
          })}
          {after > 0 ? <tr aria-hidden style={{ height: after }} /> : null}
        </tbody>
      </table>
    </div>
  );
}
