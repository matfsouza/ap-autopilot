import type { ReactNode } from "react";
import type { InvoiceDetail, Me, Payment } from "@/api/types";
import { ApiError } from "@/api/client";
import { Button } from "@/components/button";
import { TAG_FILL, type Tag } from "@/components/status-pill";
import { cn } from "@/lib/cn";
import { date, dateTime, money } from "@/lib/format";
import { useRetryPayment } from "./mutations";

const METHOD: Record<NonNullable<Payment["method"]>, string> = {
  boleto: "Boleto (linha digitável)",
  pix: "Pix para a conta do fornecedor",
  ted: "TED para a conta do fornecedor",
};

const PROVIDER: Record<string, string> = {
  fake: "Simulado (sem dinheiro real)",
  starkbank: "Stark Bank",
};

const STATE: Record<Payment["status"], { label: string; tag: Tag }> = {
  scheduled: { label: "Agendado", tag: "sky" },
  processing: { label: "No banco", tag: "yellow" },
  paid: { label: "Pago", tag: "mint" },
  failed: { label: "Recusado", tag: "red" },
};

function retryBlocker(invoice: InvoiceDetail, me: Me): string | null {
  if (me.role === "analyst") return "Quem manda o pagamento de novo é gestão ou diretoria.";
  if (invoice.totalCentavos > me.approvalLimitCentavos) {
    return `Acima da sua alçada (até ${money(me.approvalLimitCentavos)}). Quem reenvia é a diretoria.`;
  }
  return null;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 px-4 py-2">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

export function PaymentPanel({ invoice, me }: { invoice: InvoiceDetail; me: Me }) {
  const retry = useRetryPayment(invoice.id);
  const payment = invoice.payment;
  if (!payment) return null;
  const state = STATE[payment.status];
  const failed = invoice.status === "payment_failed";
  const blocker = failed ? retryBlocker(invoice, me) : null;

  return (
    <section aria-labelledby="payment-title" className="rounded-lg border border-rule bg-sheet">
      <div className="flex items-baseline justify-between border-b border-rule px-4 py-3">
        <h2 id="payment-title" className="font-semibold">
          Pagamento
        </h2>
        <span
          className={cn(
            "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium",
            TAG_FILL[state.tag],
          )}
        >
          {state.label}
        </span>
      </div>
      <dl className="divide-y divide-rule text-sm">
        <Row label="Agendado para">
          <span className="tnum">{date(payment.scheduledFor)}</span>
        </Row>
        <Row label="Forma">
          {payment.method ? METHOD[payment.method] : "Definida no envio ao banco"}
        </Row>
        {payment.provider ? (
          <Row label="Provedor">{PROVIDER[payment.provider] ?? payment.provider}</Row>
        ) : null}
        {payment.providerPaymentId ? (
          <Row label="Referência">
            <code className="font-mono text-xs break-all text-ink-2">
              {payment.providerPaymentId}
            </code>
          </Row>
        ) : null}
        {payment.attempt > 1 ? (
          <Row label="Tentativa">
            <span className="tnum">{payment.attempt}ª</span>
          </Row>
        ) : null}
        {payment.paidAt ? (
          <Row label="Pago em">
            <span className="tnum">{dateTime(payment.paidAt)}</span>
          </Row>
        ) : null}
        {payment.failedAt ? (
          <Row label="Recusado em">
            <span className="tnum">{dateTime(payment.failedAt)}</span>
          </Row>
        ) : null}
        {payment.failureReason ? (
          <Row label="Motivo">
            <span className="text-stamp">{payment.failureReason}</span>
          </Row>
        ) : null}
      </dl>

      {failed ? (
        <div className="border-t border-rule p-4">
          <p className="text-ink-2">
            Confira os dados bancários do fornecedor antes de mandar de novo. O novo envio leva
            outra referência, então o banco nunca confunde com a tentativa recusada.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              disabled={blocker !== null}
              busy={retry.isPending}
              onClick={() => retry.mutate()}
            >
              Mandar pagamento de novo
            </Button>
            {blocker ? <span className="text-xs text-ink-2">{blocker}</span> : null}
          </div>
          {retry.error ? (
            <p role="alert" className="mt-3 text-sm text-stamp">
              {retry.error instanceof ApiError
                ? `${retry.error.title}. ${retry.error.detail ?? ""}`
                : "Não foi possível mandar de novo."}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
