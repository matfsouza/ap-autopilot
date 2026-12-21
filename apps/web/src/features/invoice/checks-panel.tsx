import { Info } from "@/components/icons";
import { BlockedIcon, CheckCircleIcon, WarningIcon } from "@/components/brand/icons";
import type { Check } from "@/api/types";
import { checkLabel } from "@/lib/checks";
import { cn } from "@/lib/cn";

function icon(check: Check) {
  if (check.passed) return <CheckCircleIcon size={16} aria-hidden className="text-ok" />;
  if (check.severity === "block")
    return <BlockedIcon size={16} aria-hidden className="text-stamp" />;
  if (check.severity === "review")
    return <WarningIcon size={16} aria-hidden className="text-warn" />;
  return <Info size={16} aria-hidden className="text-info" />;
}

const ORDER = { block: 0, review: 1, info: 2 } as const;

export function ChecksPanel({ checks }: { checks: Check[] }) {
  const sorted = [...checks].sort(
    (a, b) => Number(a.passed) - Number(b.passed) || ORDER[a.severity] - ORDER[b.severity],
  );
  // A check the system could not run here (severity info) is neither ok nor a problem.
  const applicable = checks.filter((check) => check.passed || check.severity !== "info");
  const failed = applicable.filter((check) => !check.passed).length;
  return (
    <section aria-labelledby="checks-title" className="rounded-lg border border-rule bg-sheet">
      <div className="flex items-baseline justify-between border-b border-rule px-4 py-3">
        <h2 id="checks-title" className="font-semibold">
          Checagens
        </h2>
        <span className="tnum text-xs text-ink-3">
          {applicable.length - failed} de {applicable.length} ok
        </span>
      </div>
      {checks.length === 0 ? (
        <p className="px-4 py-3 text-ink-2">As checagens rodam assim que a leitura terminar.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {sorted.map((check) => (
            <li key={check.code} className="flex gap-3 px-4 py-2.5">
              <span className="mt-0.5 shrink-0">{icon(check)}</span>
              <span className="min-w-0">
                <span className={cn("block font-medium", check.passed ? "text-ink" : "text-ink")}>
                  {checkLabel(check.code)}
                  <span className="sr-only">
                    {check.passed
                      ? ": ok"
                      : check.severity === "info"
                        ? ": não se aplica"
                        : ": falhou"}
                  </span>
                </span>
                <span className={cn("block text-xs", check.passed ? "text-ink-3" : "text-ink-2")}>
                  {check.reason}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
