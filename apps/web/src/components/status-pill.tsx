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
  neutral: "bg-tag-gray text-tag-gray-fg",
  info: "bg-tag-sky text-tag-sky-fg",
  warn: "bg-tag-peach text-tag-peach-fg",
  stamp: "bg-tag-red text-tag-red-fg",
  ok: "bg-tag-mint text-tag-mint-fg",
  pen: "bg-tag-yellow text-tag-yellow-fg",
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
