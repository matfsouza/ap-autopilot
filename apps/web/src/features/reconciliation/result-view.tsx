import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { ReconciliationResult, StatementLine } from "@/api/types";
import { cn } from "@/lib/cn";
import { date, money } from "@/lib/format";

function Line({ line }: { line: StatementLine }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 sm:flex-nowrap">
      <span className="tnum w-20 shrink-0 text-xs text-ink-3">{date(line.date)}</span>
      <span className="order-last w-full truncate font-mono text-[0.8125rem] sm:order-none sm:w-auto">
        {line.description}
      </span>
      <span className="tnum ml-auto shrink-0 font-medium">{money(line.amountCentavos)}</span>
    </span>
  );
}

function Group({
  title,
  count,
  tone,
  hint,
  children,
}: {
  title: string;
  count: number;
  tone: "ok" | "warn" | "stamp";
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-rule bg-sheet">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rule px-4 py-3">
        <span
          aria-hidden
          className={cn(
            "size-2 rounded-full",
            tone === "ok"
              ? "bg-tag-mint-dot"
              : tone === "warn"
                ? "bg-tag-peach-dot"
                : "bg-tag-red-dot",
          )}
        />
        <h3 className="font-semibold">{title}</h3>
        <span className="tnum text-ink-3">{count}</span>
        <span className="ml-auto text-xs text-ink-3">{hint}</span>
      </header>
      {count === 0 ? (
        <p className="px-4 py-3 text-sm text-ink-3">Nenhum lançamento.</p>
      ) : (
        <ul className="divide-y divide-rule">{children}</ul>
      )}
    </section>
  );
}

export function ResultView({ result }: { result: ReconciliationResult }) {
  const total = result.matched.length + result.ambiguous.length + result.unmatched.length;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2" role="status">
        {total} débitos no extrato: {result.matched.length} conciliados, {result.ambiguous.length}{" "}
        ambíguos e {result.unmatched.length} sem nota.
      </p>
      <Group
        title="Ambíguos"
        count={result.ambiguous.length}
        tone="warn"
        hint="mais de uma nota com o mesmo valor; alguém escolhe"
      >
        {result.ambiguous.map(({ line, candidates }) => (
          <li key={line.id} className="space-y-1 px-4 py-2.5">
            <Line line={line} />
            <p className="sm:pl-23 text-xs text-ink-2">
              Pode ser:{" "}
              {candidates.map((candidate, index) => (
                <span key={candidate.id}>
                  {index > 0 ? " ou " : null}
                  <Link
                    to="/notas/$invoiceId"
                    params={{ invoiceId: candidate.id }}
                    className="text-pen hover:underline"
                  >
                    {candidate.supplierName}
                  </Link>
                </span>
              ))}
            </p>
          </li>
        ))}
      </Group>
      <Group
        title="Sem nota"
        count={result.unmatched.length}
        tone="stamp"
        hint="saíram do banco sem nota paga correspondente"
      >
        {result.unmatched.map((line) => (
          <li key={line.id} className="px-4 py-2.5">
            <Line line={line} />
          </li>
        ))}
      </Group>
      <Group
        title="Conciliados"
        count={result.matched.length}
        tone="ok"
        hint="valor exato, até 3 dias da data de pagamento"
      >
        {result.matched.map(({ line, invoice }) => (
          <li key={line.id} className="feed-item space-y-1 px-4 py-2.5">
            <Line line={line} />
            <Link
              to="/notas/$invoiceId"
              params={{ invoiceId: invoice.id }}
              className="block truncate sm:pl-23 text-xs text-pen hover:underline"
            >
              ↳ {invoice.supplierName} · NF {invoice.number}
            </Link>
          </li>
        ))}
      </Group>
    </div>
  );
}
