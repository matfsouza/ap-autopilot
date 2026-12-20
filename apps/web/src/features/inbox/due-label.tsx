import { cn } from "@/lib/cn";
import { date, daysUntil } from "@/lib/format";

export function DueLabel({ due, settled }: { due: string | null; settled: boolean }) {
  if (!due) return <span className="text-ink-3">—</span>;
  const days = daysUntil(due);
  const hint = settled
    ? null
    : days < 0
      ? `vencida há ${-days} d`
      : days === 0
        ? "vence hoje"
        : days <= 3
          ? `em ${days} d`
          : null;
  return (
    <span className="flex flex-col leading-tight">
      <span className="tnum">{date(due)}</span>
      {hint ? (
        <span className={cn("text-xs", days <= 0 ? "text-stamp" : "text-warn")}>{hint}</span>
      ) : null}
    </span>
  );
}
