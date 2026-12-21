import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useHotkey } from "@/lib/use-hotkey";
import { onOpenShortcuts } from "./shortcuts";

const ShortcutsDialog = lazy(() => import("./shortcuts-dialog"));

/** Listens for "?" anywhere in the app and opens the shortcuts list. */
export function ShortcutsHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => onOpenShortcuts(() => setOpen(true)), []);
  useHotkey(
    "?",
    useCallback((event: KeyboardEvent) => {
      event.preventDefault();
      setOpen((value) => !value);
    }, []),
  );
  return open ? (
    <Suspense fallback={null}>
      <ShortcutsDialog onClose={() => setOpen(false)} />
    </Suspense>
  ) : null;
}
