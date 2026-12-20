import { useLiveState } from "@/api/live";
import { cn } from "@/lib/cn";

const LABEL = { open: "Ao vivo", connecting: "Conectando…", closed: "Sem conexão" } as const;

export function LiveIndicator({ compact = false }: { compact?: boolean }) {
  const state = useLiveState();
  return (
    <span
      role="status"
      className="inline-flex items-center gap-2 text-xs text-ink-3"
      title="Atualizações em tempo real das notas"
    >
      <span className="relative grid size-2 place-items-center" aria-hidden>
        {state === "open" ? (
          <span className="live-ping absolute inset-0 rounded-full bg-ok" />
        ) : null}
        <span
          className={cn(
            "size-2 rounded-full",
            state === "open" ? "bg-ok" : state === "connecting" ? "bg-warn" : "bg-stamp",
          )}
        />
      </span>
      <span className={cn(compact && "sr-only")}>{LABEL[state]}</span>
    </span>
  );
}
