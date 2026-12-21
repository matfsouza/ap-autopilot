import { useState, type FormEvent } from "react";
import { ApiError } from "@/api/client";
import type { InvoiceDetail, Me } from "@/api/types";
import { Button } from "@/components/button";
import { Stamp } from "@/components/stamp";
import { ROLE_LABEL } from "@/features/auth/session";
import { flagLabel } from "@/lib/checks";
import { cn } from "@/lib/cn";
import { date, money } from "@/lib/format";
import { useApprove, useReject } from "./mutations";

const OPEN = new Set(["pending_approval", "needs_review", "blocked"]);

function blockedReason(invoice: InvoiceDetail) {
  return invoice.checks.find((check) => !check.passed && check.severity === "block")?.reason;
}

function headline(invoice: InvoiceDetail): {
  tone: "stamp" | "warn" | "pen" | "ok" | "neutral";
  text: string;
} {
  switch (invoice.status) {
    case "blocked":
      return { tone: "stamp", text: blockedReason(invoice) ?? "Pagamento bloqueado até revisão." };
    case "needs_review":
      return {
        tone: "warn",
        text: `Precisa de revisão: ${invoice.flags.map(flagLabel).join(", ").toLowerCase() || "alerta nas checagens"}.`,
      };
    case "pending_approval":
      // A clean invoice lands here for its amount; a flagged one for its alert, at any amount.
      return invoice.flags.length
        ? {
            tone: "pen",
            text: `Aguarda aprovação de alguém com alçada: ${invoice.flags.map(flagLabel).join(", ").toLowerCase()}.`,
          }
        : { tone: "pen", text: "Acima de R$ 5.000,00. Aguarda aprovação de alguém com alçada." };
    case "auto_approved":
      return {
        tone: "ok",
        text: "Todas as checagens passaram e o valor permite aprovação automática.",
      };
    case "approved":
      return {
        tone: "ok",
        text: `Aprovada por ${invoice.approvals.at(-1)?.by ?? "alguém da equipe"}.`,
      };
    case "rejected":
      return {
        tone: "stamp",
        text: `Rejeitada: ${invoice.approvals.at(-1)?.comment ?? "sem motivo registrado"}.`,
      };
    case "scheduled":
      return invoice.payment?.status === "processing"
        ? { tone: "pen", text: "Pagamento enviado ao banco. Aguarda a confirmação." }
        : {
            tone: "ok",
            text: `Pagamento agendado para ${date(invoice.payment?.scheduledFor ?? null)}.`,
          };
    case "payment_failed":
      return {
        tone: "stamp",
        text: `O banco recusou o pagamento: ${invoice.payment?.failureReason ?? "sem motivo informado"}.`,
      };
    case "paid":
      return { tone: "ok", text: "Paga. Aguarda o extrato para conciliar." };
    case "reconciled":
      return { tone: "ok", text: "Paga e conciliada com o extrato bancário." };
    default:
      return { tone: "neutral", text: "Lendo e conferindo o documento…" };
  }
}

const TONE = {
  stamp: "bg-tag-red text-tag-red-fg",
  warn: "bg-tag-peach text-tag-peach-fg",
  pen: "bg-tag-yellow text-tag-yellow-fg",
  ok: "bg-tag-mint text-tag-mint-fg",
  neutral: "bg-tag-gray text-tag-gray-fg",
};

function approvalBlocker(invoice: InvoiceDetail, me: Me): string | null {
  if (me.role === "analyst")
    return "Analistas revisam e corrigem. A aprovação fica com gestão ou diretoria.";
  if (invoice.status === "blocked") return "Nota bloqueada por suspeita: só pode ser rejeitada.";
  if (invoice.totalCentavos > me.approvalLimitCentavos) {
    return `Acima da sua alçada (até ${money(me.approvalLimitCentavos)}). Quem aprova é a diretoria.`;
  }
  return null;
}

function stampFor(invoice: InvoiceDetail) {
  if (invoice.status === "blocked") return <Stamp label="Bloqueada" tone="stamp" animate={false} />;
  if (invoice.status === "rejected") return <Stamp label="Rejeitada" tone="stamp" />;
  if (invoice.status === "payment_failed") return <Stamp label="Recusado" tone="stamp" />;
  if (["approved", "auto_approved", "scheduled", "paid", "reconciled"].includes(invoice.status)) {
    const auto = invoice.decision === "auto_approve";
    return (
      <Stamp
        label={
          invoice.status === "reconciled"
            ? "Conciliada"
            : invoice.status === "paid"
              ? "Paga"
              : "Aprovada"
        }
        detail={auto ? "automaticamente" : undefined}
        tone="ok"
      />
    );
  }
  return null;
}

export function DecisionPanel({ invoice, me }: { invoice: InvoiceDetail; me: Me }) {
  const [mode, setMode] = useState<"idle" | "approve" | "reject">("idle");
  const [text, setText] = useState("");
  const approve = useApprove(invoice.id);
  const reject = useReject(invoice.id);
  const info = headline(invoice);
  const blocker = approvalBlocker(invoice, me);
  const canReject = me.role !== "analyst";
  const open = OPEN.has(invoice.status);
  const error = approve.error ?? reject.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const done = { onSuccess: () => setMode("idle") };
    if (mode === "approve") approve.mutate(text.trim(), done);
    if (mode === "reject") reject.mutate(text.trim(), done);
  };

  return (
    <section aria-labelledby="decision-title" className="rounded-lg border border-rule bg-sheet">
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0 flex-[1_1_12rem]">
          <h2 id="decision-title" className="font-semibold">
            Decisão
          </h2>
          <p className={cn("mt-2 w-fit rounded-md px-3 py-2 text-sm", TONE[info.tone])}>
            {info.text}
          </p>
        </div>
        <div key={invoice.status} className="shrink-0 pt-1" aria-hidden>
          {stampFor(invoice)}
        </div>
      </div>

      {open ? (
        <div className="border-t border-rule p-4">
          {mode === "idle" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                disabled={blocker !== null}
                onClick={() => {
                  setText("");
                  setMode("approve");
                }}
              >
                Aprovar
              </Button>
              <Button
                variant="danger"
                disabled={!canReject}
                onClick={() => {
                  setText("");
                  setMode("reject");
                }}
              >
                Rejeitar
              </Button>
              <span className="text-xs text-ink-3">
                Você entra como {ROLE_LABEL[me.role].toLowerCase()}
                {me.role === "analyst" ? "" : `, alçada até ${money(me.approvalLimitCentavos)}`}.
              </span>
              {blocker ? <p className="w-full text-xs text-ink-2">{blocker}</p> : null}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <label className="block">
                <span className="text-sm font-medium">
                  {mode === "approve" ? "Comentário (opcional)" : "Motivo da rejeição"}
                </span>
                <textarea
                  autoFocus
                  rows={2}
                  maxLength={280}
                  required={mode === "reject"}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={
                    mode === "approve"
                      ? "Ex.: conferido com o contrato"
                      : "Ex.: boleto não é do fornecedor"
                  }
                  className="mt-1.5 w-full resize-none rounded-md bg-sheet px-3 py-2 shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-shadow duration-100 outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant={mode === "approve" ? "primary" : "danger"}
                  busy={approve.isPending || reject.isPending}
                  disabled={mode === "reject" && text.trim().length < 3}
                >
                  {mode === "approve"
                    ? `Aprovar ${money(invoice.totalCentavos)}`
                    : "Confirmar rejeição"}
                </Button>
                <Button variant="ghost" onClick={() => setMode("idle")}>
                  Cancelar
                </Button>
              </div>
            </form>
          )}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-stamp">
              {error instanceof ApiError
                ? `${error.title}. ${error.detail ?? ""}`
                : "Não foi possível concluir."}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
