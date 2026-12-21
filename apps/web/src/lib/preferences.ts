import { useSyncExternalStore } from "react";

/*
  Display preferences, kept in localStorage and applied as data attributes on
  <html>. public/theme-init.js applies the same attributes before the first
  paint, so keep the key and the attribute names in step with it.
*/

export type ThemeChoice = "light" | "dark" | "system";
export type TextSize = "normal" | "large" | "larger";

export interface Preferences {
  theme: ThemeChoice;
  textSize: TextSize;
  reduceMotion: boolean;
  moreContrast: boolean;
  underlineLinks: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  textSize: "normal",
  reduceMotion: false,
  moreContrast: false,
  underlineLinks: false,
};

export const STORAGE_KEY = "ap-prefs";
const LEGACY_THEME_KEY = "ap-theme";

const THEMES: readonly ThemeChoice[] = ["light", "dark", "system"];
const SIZES: readonly TextSize[] = ["normal", "large", "larger"];

/** Reads whatever is stored, keeping only values it recognises. */
export function parsePreferences(raw: string | null, legacyTheme: string | null): Preferences {
  let stored: Record<string, unknown> = {};
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      stored = value as Record<string, unknown>;
    }
  } catch {
    // corrupt entry: fall back to the defaults
  }
  const pick = <T>(options: readonly T[], value: unknown, fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  const flag = (value: unknown) => value === true;
  return {
    theme: pick(THEMES, stored.theme, pick(THEMES, legacyTheme, DEFAULT_PREFERENCES.theme)),
    textSize: pick(SIZES, stored.textSize, DEFAULT_PREFERENCES.textSize),
    reduceMotion: flag(stored.reduceMotion),
    moreContrast: flag(stored.moreContrast),
    underlineLinks: flag(stored.underlineLinks),
  };
}

function load(): Preferences {
  try {
    return parsePreferences(
      localStorage.getItem(STORAGE_KEY),
      localStorage.getItem(LEGACY_THEME_KEY),
    );
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

const darkQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice !== "system") return choice;
  return darkQuery()?.matches ? "dark" : "light";
}

let current: Preferences | null = null;
const listeners = new Set<() => void>();

function apply(prefs: Preferences) {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(prefs.theme);
  const set = (name: string, on: boolean, value = "true") => {
    if (on) root.setAttribute(name, value);
    else root.removeAttribute(name);
  };
  set("data-text", prefs.textSize !== "normal", prefs.textSize);
  set("data-motion", prefs.reduceMotion, "reduce");
  set("data-contrast", prefs.moreContrast, "more");
  set("data-underline", prefs.underlineLinks);
}

export function getPreferences(): Preferences {
  current ??= load();
  return current;
}

/**
 * Updates and persists the preferences. A theme change happens in one frame:
 * colour transitions are paused for the swap so the page doesn't smear.
 */
export function setPreferences(patch: Partial<Preferences>) {
  const next = { ...getPreferences(), ...patch };
  const root = document.documentElement;
  const before = root.dataset.theme;
  current = next;
  if (resolveTheme(next.theme) !== before) root.classList.add("theme-swap");
  apply(next);
  void root.offsetHeight;
  requestAnimationFrame(() => root.classList.remove("theme-swap"));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // private mode: the choice just won't survive a reload
  }
  listeners.forEach((notify) => notify());
}

let watching = false;
export function subscribePreferences(listener: () => void) {
  listeners.add(listener);
  if (!watching) {
    watching = true;
    darkQuery()?.addEventListener("change", () => {
      if (getPreferences().theme !== "system") return;
      apply(getPreferences());
      listeners.forEach((notify) => notify());
    });
  }
  return () => listeners.delete(listener);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribePreferences, getPreferences, () => DEFAULT_PREFERENCES);
}
