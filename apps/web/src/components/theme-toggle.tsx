import { Moon, Sun } from "lucide-react";
import type { MouseEvent } from "react";
import { setTheme, useTheme } from "@/lib/theme";

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTheme(next, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={next === "dark" ? "Usar tema escuro" : "Usar tema claro"}
      className="press grid size-8 place-items-center rounded-md text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
    >
      {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
    </button>
  );
}
