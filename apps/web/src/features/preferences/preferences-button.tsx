import { lazy, Suspense, useCallback, useId, useRef, useState } from "react";
import { SettingsIcon } from "@/components/brand/icons";
import { cn } from "@/lib/cn";

const PreferencesPanel = lazy(() => import("./preferences-panel"));

interface PreferencesButtonProps {
  /** Where the panel opens relative to the button. */
  placement: "above" | "below";
  /** Show the link to the keyboard shortcuts (only inside the app). */
  shortcuts?: boolean;
  className?: string;
}

export function PreferencesButton({
  placement,
  shortcuts = false,
  className,
}: PreferencesButtonProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) button.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Acessibilidade e aparência"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "press grid size-7 place-items-center rounded-md text-ink-3 transition-[background-color,color,scale] duration-100 hover:bg-well hover:text-ink aria-expanded:bg-well aria-expanded:text-ink",
          className,
        )}
      >
        <SettingsIcon size={16} aria-hidden />
      </button>
      {open ? (
        <Suspense fallback={null}>
          <PreferencesPanel
            id={id}
            anchor={button}
            placement={placement}
            shortcuts={shortcuts}
            onClose={close}
          />
        </Suspense>
      ) : null}
    </>
  );
}
