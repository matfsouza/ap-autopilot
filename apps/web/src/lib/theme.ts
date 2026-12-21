import { useSyncExternalStore } from "react";
import { setPreferences, subscribePreferences } from "./preferences";

export type Theme = "light" | "dark";

function read(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  setPreferences({ theme });
}

/** The theme on screen right now, with "system" already resolved. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribePreferences, read, () => "light");
}
