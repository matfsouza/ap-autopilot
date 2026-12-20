import type { InvoiceStatus } from "@/api/types";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "info" | "warn" | "stamp" | "ok" | "pen";

export const STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  received: { label: "Recebida", tone: "neutral" },
  extracted: { label: "Extraída", tone: "neutral" },
  needs_review: { label: "Em revisão", tone: "warn" },
  validated: { label: "Validada", tone: "info" },
  blocked: { label: "Bloqueada", tone: "stamp" },
  auto_approved: { label: "Aprovada auto.", tone: "ok" },
  pending_approval: { label: "Aguardando aprovação", tone: "pen" },
  approved: { label: "Aprovada", tone: "ok" },
  rejected: { label: "Rejeitada", tone: "stamp" },
  scheduled: { label: "Agendada", tone: "info" },
  paid: { label: "Paga", tone: "ok" },
  reconciled: { label: "Conciliada", tone: "ok" },
};

const tones: Record<Tone, string> = {
  neutral: "bg-well text-ink-2",
  info: "bg-info-wash text-info",
  warn: "bg-warn-wash text-warn",
  stamp: "bg-stamp-wash text-stamp",
  ok: "bg-ok-wash text-ok",
  pen: "bg-pen-wash text-pen",
};

export function StatusPill({ status, className }: { status: InvoiceStatus; className?: string }) {
  const { label, tone } = STATUS[status];
  return (
    <span
      className={cn(
        "status-pill inline-flex h-5 items-center gap-1.5 rounded-full pr-2 pl-1.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
