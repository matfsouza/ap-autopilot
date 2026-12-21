import type { InvoiceStatus, InvoiceSummary } from "@/api/types";
import { STATUS, TAG_DOT } from "@/components/status-pill";
import { cn } from "@/lib/cn";
import { integer, money } from "@/lib/format";
import { addDays, summarize, todayInBrazil } from "./summary";

const FILTERS: { status: InvoiceStatus; label: string; hint: string }[] = [
  { status: "needs_review", label: "Em revisão", hint: "Leitura ou dado a conferir" },
  { status: "blocked", label: "Bloqueadas", hint: "Suspeita de fraude, não paga" },
  {
    status: "pending_approval",
    label: "Aguardando aprovação",
    hint: "Acima da aprovação automática",
  },
];

const shortDate = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

function plural(count: number) {
  return `${integer(count)} ${count === 1 ? "nota" : "notas"}`;
}

interface InboxSummaryProps {
  invoices: readonly InvoiceSummary[] | undefined;
  status: InvoiceStatus | undefined;
  onStatus: (status: InvoiceStatus | undefined) => void;
}

/** What needs a person and what leaves the account this week. The first three filter the list. */
export function InboxSummaryStrip({ invoices, status, onStatus }: InboxSummaryProps) {
  const today = todayInBrazil(new Date());
  const summary = invoices ? summarize(invoices, today) : null;
  const weekEnd = shortDate.format(new Date(`${addDays(today, 7)}T00:00:00Z`));

  return (
    <section aria-labelledby="inbox-summary-title" className="@container">
      <h2 id="inbox-summary-title" className="sr-only">
        Resumo
      </h2>
      <ul className="grid grid-cols-1 gap-px @[17rem]:grid-cols-2 @[40rem]:grid-cols-4 overflow-hidden rounded-lg border border-rule bg-rule">
        {FILTERS.map(({ status: value, label, hint }) => {
          const bucket = summary?.byStatus[value];
          const active = status === value;
          const { tag } = STATUS[value];
          return (
            <li key={value} className="bg-sheet">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onStatus(active ? undefined : value)}
                className={cn(
                  "group flex h-full w-full flex-col items-start px-3 py-3 @[20rem]:px-4 text-left transition-colors duration-100",
                  active ? "bg-well-strong" : "hover:bg-well",
                )}
              >
                <span className="flex items-center gap-1.5 text-[0.8125rem] text-ink-2">
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: TAG_DOT[tag] }}
                  />
                  {label}
                </span>
                <span className="tnum mt-1 font-serif text-lg leading-tight font-medium whitespace-nowrap text-ink @[20rem]:text-xl @[26rem]:text-2xl @[40rem]:text-xl @[48rem]:text-2xl">
                  {summary ? integer(bucket?.count ?? 0) : "–"}
                </span>
                <span className="tnum mt-0.5 text-xs text-ink-3">
                  {bucket ? money(bucket.totalCentavos) : hint}
                </span>
                <span className="sr-only">
                  {active ? ", filtro ativo. Clique para ver todas." : `, ${hint}. Filtrar.`}
                </span>
              </button>
            </li>
          );
        })}
        <li className="bg-sheet">
          <div className="flex h-full flex-col items-start px-3 py-3 @[20rem]:px-4">
            <span className="text-[0.8125rem] text-ink-2">A pagar até {weekEnd}</span>
            <span className="tnum mt-1 font-serif text-lg leading-tight font-medium whitespace-nowrap text-ink @[20rem]:text-xl @[26rem]:text-2xl @[40rem]:text-xl @[48rem]:text-2xl">
              {summary ? money(summary.dueThisWeek.totalCentavos) : "–"}
            </span>
            <span className="tnum mt-0.5 text-xs text-ink-3">
              {summary
                ? `${plural(summary.dueThisWeek.count)} aprovadas ou agendadas`
                : "Aprovadas ou agendadas"}
            </span>
          </div>
        </li>
      </ul>
    </section>
  );
}
