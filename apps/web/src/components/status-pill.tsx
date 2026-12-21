import type { InvoiceStatus } from "@/api/types";
import { cn } from "@/lib/cn";

export type Tag = "gray" | "peach" | "yellow" | "mint" | "sky" | "lilac" | "red";

export const STATUS: Record<InvoiceStatus, { label: string; tag: Tag }> = {
  received: { label: "Recebida", tag: "gray" },
  extracted: { label: "Extraída", tag: "gray" },
  needs_review: { label: "Em revisão", tag: "peach" },
  validated: { label: "Validada", tag: "lilac" },
  blocked: { label: "Bloqueada", tag: "red" },
  auto_approved: { label: "Aprovada auto.", tag: "mint" },
  pending_approval: { label: "Aguardando aprovação", tag: "yellow" },
  approved: { label: "Aprovada", tag: "mint" },
  rejected: { label: "Rejeitada", tag: "red" },
  scheduled: { label: "Agendada", tag: "sky" },
  payment_failed: { label: "Pagamento falhou", tag: "red" },
  paid: { label: "Paga", tag: "mint" },
  reconciled: { label: "Conciliada", tag: "gray" },
};

export const TAG_FILL: Record<Tag, string> = {
  gray: "bg-tag-gray text-tag-gray-fg",
  peach: "bg-tag-peach text-tag-peach-fg",
  yellow: "bg-tag-yellow text-tag-yellow-fg",
  mint: "bg-tag-mint text-tag-mint-fg",
  sky: "bg-tag-sky text-tag-sky-fg",
  lilac: "bg-tag-lilac text-tag-lilac-fg",
  red: "bg-tag-red text-tag-red-fg",
};

export const TAG_DOT: Record<Tag, string> = {
  gray: "var(--tag-gray-dot)",
  peach: "var(--tag-peach-dot)",
  yellow: "var(--tag-yellow-dot)",
  mint: "var(--tag-mint-dot)",
  sky: "var(--tag-sky-dot)",
  lilac: "var(--tag-lilac-dot)",
  red: "var(--tag-red-dot)",
};

export function StatusPill({ status, className }: { status: InvoiceStatus; className?: string }) {
  const { label, tag } = STATUS[status];
  return (
    <span
      className={cn(
        "status-pill inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap",
        TAG_FILL[tag],
        className,
      )}
    >
      {label}
    </span>
  );
}
