import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ApiError } from "@/api/client";
import type { InvoiceSummary, Me } from "@/api/types";
import { Button } from "@/components/button";
import { Stamp } from "@/components/stamp";
import { DueLabel } from "@/features/inbox/due-label";
import { useApprove, useReject } from "@/features/invoice/mutations";
import { flagLabel } from "@/lib/checks";
import { cnpj, money, relative } from "@/lib/format";

export type Outcome = "approved" | "rejected";

interface ApprovalCardProps {
  invoice: InvoiceSummary;
  me: Me;
  outcome: Outcome | null;
  onDecided: (outcome: Outcome) => void;
}

export function ApprovalCard({ invoice, me, outcome, onDecided }: ApprovalCardProps) {
  // The queue refetches right after a decision; record it first so the card stays for its stamp.
  const approve = useApprove(invoice.id, () => onDecided("approved"));
  const reject = useReject(invoice.id, () => onDecided("rejected"));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const overLimit = invoice.totalCentavos > me.approvalLimitCentavos;
  const error = approve.error ?? reject.error;

  const submitReject = (event: FormEvent) => {
    event.preventDefault();
    reject.mutate(reason.trim());
  };

  return (
    <li className="relative overflow-hidden rounded-lg border border-rule bg-sheet">
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <Link
            to="/notas/$invoiceId"
            params={{ invoiceId: invoice.id }}
            className="block truncate font-medium decoration-rule-strong hover:underline"
          >
            {invoice.supplierName}
          </Link>
          <p className="tnum mt-0.5 text-xs text-ink-3">
            {cnpj(invoice.supplierCnpj)} · NF {invoice.number} ·{" "}
            <span className="whitespace-nowrap">recebida {relative(invoice.receivedAt)}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-serif text-xl font-medium">{money(invoice.totalCentavos)}</span>
            <DueLabel due={invoice.dueDate} settled={false} />
            {invoice.flags.length ? (
              <span className="text-xs text-warn">{invoice.flags.map(flagLabel).join(" · ")}</span>
            ) : null}
          </div>
        </div>

        {outcome ? null : rejecting ? (
          <form onSubmit={submitReject} className="flex flex-wrap items-center gap-2 sm:w-80">
            <input
              autoFocus
              value={reason}
              maxLength={280}
              onChange={(event) => setReason(event.target.value)}
              aria-label="Motivo da rejeição"
              placeholder="Motivo da rejeição"
              className="h-8 min-w-0 flex-1 rounded-md bg-sheet px-3 shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-shadow duration-100 outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
            />
            <Button
              type="submit"
              variant="danger"
              size="sm"
              busy={reject.isPending}
              disabled={reason.trim().length < 3}
            >
              Rejeitar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
              Voltar
            </Button>
          </form>
        ) : (
          <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setRejecting(true)}>
                Rejeitar
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={overLimit}
                busy={approve.isPending}
                onClick={() => approve.mutate("")}
              >
                Aprovar
              </Button>
            </div>
            {overLimit ? (
              <span className="text-xs text-ink-3">Acima da sua alçada · vai para a diretoria</span>
            ) : null}
          </div>
        )}
      </div>

      {error ? (
        <p role="alert" className="border-t border-rule px-4 py-2 text-sm text-stamp">
          {error instanceof ApiError ? (error.detail ?? error.title) : "Não foi possível concluir."}
        </p>
      ) : null}

      {outcome ? (
        <div role="status" className="absolute inset-y-0 right-6 flex items-center">
          <Stamp
            label={outcome === "approved" ? "Aprovada" : "Rejeitada"}
            tone={outcome === "approved" ? "ok" : "stamp"}
          />
        </div>
      ) : null}
    </li>
  );
}
