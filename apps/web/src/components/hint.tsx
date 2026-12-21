import { useState, type ReactNode } from "react";
import { Info, X } from "@/components/icons";

function seen(id: string) {
  try {
    return localStorage.getItem(`ap-hint:${id}`) === "done";
  } catch {
    return false;
  }
}

/** A one-time tip for first visits. Dismissing it is remembered in this browser. */
export function Hint({
  id,
  label = "Dica",
  children,
}: {
  id: string;
  /** Names the landmark; give each hint on a page its own. */
  label?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => !seen(id));
  if (!open) return null;

  const dismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(`ap-hint:${id}`, "done");
    } catch {
      // private mode: the tip comes back next visit
    }
  };

  return (
    <aside
      aria-label={label}
      className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg bg-tag-sky px-4 py-3 text-[0.8125rem] text-tag-sky-fg"
    >
      <Info size={16} aria-hidden className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-[1_1_min(16rem,80%)]">{children}</div>
      <button
        type="button"
        onClick={dismiss}
        className="press -my-1 -mr-2 ml-auto inline-flex h-7 pointer-coarse:-my-2 pointer-coarse:h-9 shrink-0 items-center gap-1 rounded-md px-2 font-medium transition-[background-color,scale] duration-100 hover:bg-[rgb(0_0_0/0.06)]"
      >
        <X size={12} aria-hidden />
        Entendi
      </button>
    </aside>
  );
}
