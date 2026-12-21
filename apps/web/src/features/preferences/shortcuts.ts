const EVENT = "ap:shortcuts";

/** Asks the app shell to show the keyboard shortcuts dialog. */
export function openShortcuts() {
  window.dispatchEvent(new Event(EVENT));
}

export function onOpenShortcuts(handler: () => void) {
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
