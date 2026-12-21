import { Shield, ShieldWarning } from "@/components/icons";
import type { AuditVerification } from "@/api/types";
import { AuditVerifiedArt } from "@/components/brand/art";
import { InkUnderline } from "@/components/stamp";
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
  const Icon = state === "broken" ? ShieldWarning : Shield;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-4 rounded-lg border p-4 transition-colors duration-200",
        state === "valid" && "border-transparent bg-tag-mint text-tag-mint-fg",
        state === "broken" && "border-transparent bg-tag-red text-tag-red-fg",
        (state === "idle" || state === "checking") && "border-rule bg-sheet",
      )}
    >
      {state === "valid" ? (
        <AuditVerifiedArt className="seal-land -my-2 size-20" />
      ) : (
        <span
          key={state}
          className={cn(
            "seal grid size-11 shrink-0 place-items-center rounded-full",
            state === "broken" && "seal-land bg-sheet/70 text-stamp",
            state === "idle" && "bg-well text-ink-3",
            state === "checking" && "seal-spin bg-well text-ink-2",
          )}
        >
          <Icon size={24} aria-hidden />
        </span>
      )}
      <div className="min-w-0">
        <p className="inline-flex flex-col font-semibold">
          {state === "valid"
            ? "Trilha íntegra"
            : state === "broken"
              ? `Trilha adulterada no evento #${result?.brokenAt ?? "?"}`
              : state === "checking"
                ? "Recalculando os hashes…"
                : "Trilha não verificada nesta sessão"}
          {state === "valid" ? <InkUnderline className="-mt-0.5 text-tag-mint-dot" /> : null}
        </p>
        <p className={cn("text-sm", state === "valid" || state === "broken" ? "" : "text-ink-2")}>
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
