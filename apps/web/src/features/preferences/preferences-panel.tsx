import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { X } from "@/components/icons";
import { Kbd } from "@/components/kbd";
import { cn } from "@/lib/cn";
import {
  DEFAULT_PREFERENCES,
  setPreferences,
  usePreferences,
  type Preferences,
  type TextSize,
  type ThemeChoice,
} from "@/lib/preferences";
import { openShortcuts } from "./shortcuts";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
  { value: "system", label: "Do sistema" },
];

const SIZES: { value: TextSize; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Grande" },
  { value: "larger", label: "Maior" },
];

const TOGGLES: {
  key: "reduceMotion" | "moreContrast" | "underlineLinks";
  label: string;
  hint: string;
}[] = [
  {
    key: "reduceMotion",
    label: "Reduzir movimento",
    hint: "Tira animações e transições, mesmo que o sistema não peça.",
  },
  {
    key: "moreContrast",
    label: "Mais contraste",
    hint: "Texto secundário e linhas mais escuros.",
  },
  { key: "underlineLinks", label: "Sublinhar links", hint: "Links ficam sublinhados no conteúdo." },
];

function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-ink-2">{legend}</legend>
      <div className="mt-1.5 grid grid-cols-3 gap-0.5 rounded-md bg-well p-0.5">
        {options.map((option) => (
          <label
            key={option.value}
            className="relative grid h-7 cursor-pointer place-items-center rounded-[0.1875rem] text-[0.8125rem] text-ink-2 transition-[background-color,color] duration-100 hover:text-ink has-checked:bg-sheet has-checked:font-medium has-checked:text-ink has-checked:shadow-[0_0_0_1px_var(--rule),0_1px_2px_hsl(var(--shadow-color)/0.08)] has-focus-visible:outline-2 has-focus-visible:outline-focus"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface PanelProps {
  id: string;
  anchor: RefObject<HTMLButtonElement | null>;
  placement: "above" | "below";
  shortcuts: boolean;
  onClose: (restoreFocus: boolean) => void;
}

/** Non-modal dialog: Esc or a click outside closes it, focus goes back to the button. */
export default function PreferencesPanel({
  id,
  anchor,
  placement,
  shortcuts,
  onClose,
}: PanelProps) {
  const prefs = usePreferences();
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      const style = panel.current?.style;
      if (!rect || !style) return;
      // Not innerWidth: on phones it grows with the panel before the panel is placed.
      const screen = document.documentElement.clientWidth;
      const width = Math.min(320, screen - 16);
      const alignEnd = Math.max(8, Math.min(rect.right - width, screen - width - 8));
      const alignStart = rect.left + width + 8 <= screen ? rect.left : alignEnd;
      style.width = `${width}px`;
      if (placement === "above") {
        style.left = `${alignStart}px`;
        style.bottom = `${window.innerHeight - rect.top + 8}px`;
        style.maxHeight = `${rect.top - 16}px`;
      } else {
        style.left = `${alignEnd}px`;
        style.top = `${rect.bottom + 8}px`;
        style.maxHeight = `${window.innerHeight - rect.bottom - 16}px`;
      }
    };
    place();
    panel.current?.focus();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor, placement]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose(true);
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [anchor, onClose]);

  const update = (patch: Partial<Preferences>) => setPreferences(patch);
  const isDefault = (Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[]).every(
    (key) => prefs[key] === DEFAULT_PREFERENCES[key],
  );

  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && !panel.current?.contains(next) && !anchor.current?.contains(next))
          onClose(false);
      }}
      className={cn(
        "prefs-panel fixed z-50 overflow-y-auto overscroll-contain rounded-lg border border-rule bg-sheet p-4 text-sm text-ink shadow-float outline-none",
        placement === "above" ? "origin-bottom-left" : "origin-top-right",
      )}
    >
      <div className="flex items-center justify-between">
        <h2 id={`${id}-title`} className="font-semibold">
          Acessibilidade e aparência
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          onClick={() => onClose(true)}
          className="press -mr-1.5 grid size-7 place-items-center rounded-md text-ink-3 transition-[background-color,color,scale] duration-100 hover:bg-well hover:text-ink"
        >
          <X size={14} aria-hidden />
        </button>
      </div>
      <p className="mt-0.5 text-xs text-ink-3">Fica salvo neste navegador.</p>

      <div className="mt-4 space-y-4">
        <Segmented
          legend="Tema"
          name={`${id}-theme`}
          options={THEMES}
          value={prefs.theme}
          onChange={(theme) => update({ theme })}
        />
        <Segmented
          legend="Tamanho do texto"
          name={`${id}-size`}
          options={SIZES}
          value={prefs.textSize}
          onChange={(textSize) => update({ textSize })}
        />
        <ul className="space-y-1">
          {TOGGLES.map((toggle) => (
            <li key={toggle.key}>
              <label className="-mx-2 flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 transition-colors duration-100 hover:bg-well">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{toggle.label}</span>
                  <span className="block text-xs text-ink-3">{toggle.hint}</span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={prefs[toggle.key]}
                  onChange={(event) => update({ [toggle.key]: event.target.checked })}
                  className="switch mt-0.5"
                />
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div
        className={cn(
          "mt-3 flex items-center gap-2 border-t border-rule pt-3",
          shortcuts ? "justify-between" : "justify-end",
        )}
      >
        {shortcuts ? (
          <button
            type="button"
            onClick={() => {
              onClose(false);
              openShortcuts();
            }}
            className="inline-flex items-center gap-1.5 rounded-md text-[0.8125rem] text-ink-2 hover:text-ink"
          >
            Atalhos de teclado <Kbd>?</Kbd>
          </button>
        ) : null}
        <button
          type="button"
          disabled={isDefault}
          onClick={() => update(DEFAULT_PREFERENCES)}
          className="rounded-md text-[0.8125rem] text-ink-2 hover:text-ink disabled:text-ink-3 disabled:opacity-70"
        >
          Restaurar padrão
        </button>
      </div>
    </div>
  );
}
