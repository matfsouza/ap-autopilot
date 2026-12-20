import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "./motion";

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
 * Switches theme with a circular reveal that grows from the toggle. Falls back
 * to an instant swap when view transitions or motion are unavailable.
 */
export function setTheme(theme: Theme, origin?: { x: number; y: number }) {
  if (!origin || prefersReducedMotion() || typeof document.startViewTransition !== "function") {
    apply(theme);
    return;
  }
  const radius = Math.hypot(
    Math.max(origin.x, innerWidth - origin.x),
    Math.max(origin.y, innerHeight - origin.y),
  );
  const transition = document.startViewTransition(() => apply(theme));
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${origin.x}px ${origin.y}px)`,
            `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
          ],
        },
        {
          duration: 420,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {
      // skipped transitions (hidden tab, rapid toggles) still apply the theme
    });
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "light");
}
