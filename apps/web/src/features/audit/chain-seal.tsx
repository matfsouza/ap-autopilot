import { Shield, ShieldWarning } from "@/components/icons";
import { ShieldCheck } from "@/components/icons/shell";
import type { AuditVerification } from "@/api/types";
import { cn } from "@/lib/cn";
import { integer } from "@/lib/format";

export function ChainSeal({
  result,
  checking,
}: {
  result: AuditVerification | undefined;
  checking: boolean;
}) {
  const state = checking ? "checking" : !result ? "idle" : result.valid ? "valid" : "broken";
  const Icon = state === "valid" ? ShieldCheck : state === "broken" ? ShieldWarning : Shield;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-4 rounded-lg border p-4 transition-colors duration-300",
        state === "valid" && "border-ok/30 bg-ok-wash",
        state === "broken" && "border-stamp/30 bg-stamp-wash",
        (state === "idle" || state === "checking") && "border-rule bg-sheet",
      )}
    >
      <span
        key={state}
        className={cn(
          "seal grid size-12 shrink-0 place-items-center rounded-full",
          state === "valid" && "seal-land bg-ok text-sheet",
          state === "broken" && "seal-land bg-stamp text-sheet",
          state === "idle" && "bg-well text-ink-3",
          state === "checking" && "seal-spin bg-well text-ink-2",
        )}
      >
        <Icon size={22} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">
          {state === "valid"
            ? "Trilha íntegra"
            : state === "broken"
              ? `Trilha adulterada no evento #${result?.brokenAt ?? "?"}`
              : state === "checking"
                ? "Recalculando os hashes…"
                : "Trilha não verificada nesta sessão"}
        </p>
        <p className="text-sm text-ink-2">
          {state === "valid"
            ? `${integer(result?.checkedEvents ?? 0)} eventos conferidos, cada hash bate com o anterior.`
            : state === "broken"
              ? "O hash gravado não confere com o conteúdo. Todo evento depois dele fica sob suspeita."
              : "Cada evento guarda o SHA-256 do anterior. Mudar um registro quebra a corrente dali em diante."}
        </p>
      </div>
    </div>
  );
}
