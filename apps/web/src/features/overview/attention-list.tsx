import { Link } from "@tanstack/react-router";
import { CaretRight } from "@/components/icons";
import type { InvoiceStatus, MetricsSummary } from "@/api/types";
import { cn } from "@/lib/cn";

const ITEMS: { status: InvoiceStatus; title: string; hint: string; dot: string }[] = [
  {
    status: "blocked",
    title: "Bloqueadas por suspeita",
    hint: "Boleto de terceiro, duplicidade ou linha digitável inválida",
    dot: "bg-tag-red-dot",
  },
  {
    status: "needs_review",
    title: "Em revisão",
    hint: "Divergência com pedido, conta alterada ou leitura incerta",
    dot: "bg-tag-peach-dot",
  },
  {
    status: "pending_approval",
    title: "Aguardando aprovação",
    hint: "Acima de R$ 5.000,00, seguem a alçada de cada pessoa",
    dot: "bg-tag-yellow-dot",
  },
];

export function AttentionList({ byStatus }: { byStatus: MetricsSummary["byStatus"] }) {
  return (
    <section aria-labelledby="attention-title" className="rounded-lg border border-rule bg-sheet">
      <h2 id="attention-title" className="border-b border-rule px-4 py-3 font-semibold">
        Precisa de alguém
      </h2>
      <ul className="divide-y divide-rule">
        {ITEMS.map((item) => {
          const count = byStatus[item.status] ?? 0;
          return (
            <li key={item.status}>
              <Link
                to={item.status === "pending_approval" ? "/aprovacoes" : "/notas"}
                search={item.status === "pending_approval" ? {} : { status: item.status }}
                className="group flex items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-well"
              >
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", item.dot)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{item.title}</span>
                  <span className="block truncate text-xs text-ink-3">{item.hint}</span>
                </span>
                <span className="tnum font-serif text-xl font-medium text-ink">{count}</span>
                <CaretRight
                  size={16}
                  aria-hidden
                  className="text-ink-3 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
