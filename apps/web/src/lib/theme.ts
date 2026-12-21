import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "ap-theme";
const listeners = new Set<() => void>();

function read(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // private mode: the choice just won't survive a reload
  }
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Swaps the theme in one frame. Every surface changes colour at once, so the
 * per-element colour transitions are paused for the swap instead of smearing.
 */
export function setTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.add("theme-swap");
  apply(theme);
  void root.offsetHeight;
  requestAnimationFrame(() => root.classList.remove("theme-swap"));
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "light");
}
