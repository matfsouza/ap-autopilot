import { useQuery } from "@tanstack/react-query";
import { invoiceAuditQuery } from "@/api/queries";
import type { InvoiceDetail } from "@/api/types";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";

const DOT: Record<string, string> = {
  received: "bg-tag-gray-dot",
  extracted: "bg-tag-lilac-dot",
  validated: "bg-tag-lilac-dot",
  decision: "bg-tag-yellow-dot",
  approved: "bg-tag-mint-dot",
  rejected: "bg-tag-red-dot",
  corrected: "bg-tag-peach-dot",
  scheduled: "bg-tag-sky-dot",
  submitted: "bg-tag-sky-dot",
  payment_failed: "bg-tag-red-dot",
  paid: "bg-tag-mint-dot",
  reconciled: "bg-tag-mint-dot",
};

export function TimelinePanel({ invoice }: { invoice: InvoiceDetail }) {
  const audit = useQuery(invoiceAuditQuery(invoice.id));
  const last = audit.data?.at(-1);
  return (
    <section aria-labelledby="timeline-title" className="rounded-lg border border-rule bg-sheet">
      <h2 id="timeline-title" className="border-b border-rule px-4 py-3 font-semibold">
        Linha do tempo
      </h2>
      <ol className="relative px-4 py-3">
        {invoice.timeline.map((entry, index) => (
          <li key={`${entry.at}-${index}`} className="feed-item relative flex gap-3 pb-3 last:pb-0">
            <span aria-hidden className="relative flex w-2 justify-center">
              <span className={cn("mt-1.5 size-2 rounded-full", DOT[entry.type] ?? "bg-ink-3")} />
              {index < invoice.timeline.length - 1 ? (
                <span className="absolute top-4 bottom-[-0.25rem] w-px bg-rule" />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ink">{entry.summary}</span>
              <time dateTime={entry.at} className="tnum block text-xs text-ink-3">
                {dateTime(entry.at)}
              </time>
            </span>
          </li>
        ))}
      </ol>
      {last ? (
        <p className="border-t border-rule px-4 py-2.5 text-xs text-ink-3">
          {audit.data?.length} eventos na trilha de auditoria · último hash{" "}
          <code className="font-mono text-ink-2">{last.hash.slice(0, 12)}…</code>
        </p>
      ) : null}
    </section>
  );
}
