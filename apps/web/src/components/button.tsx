import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary: "bg-pen-fill text-pen-ink hover:bg-pen-fill-hover",
  secondary: "text-ink shadow-[inset_0_0_0_1px_var(--rule-strong)] hover:bg-well",
  ghost: "text-ink-2 hover:bg-well hover:text-ink",
  danger: "text-stamp shadow-[inset_0_0_0_1px_var(--rule-strong)] hover:bg-well",
};

const sizes: Record<Size, string> = {
  sm: "h-7 pointer-coarse:h-9 px-2 pointer-coarse:px-3 text-[0.8125rem] gap-1.5",
  md: "h-8 pointer-coarse:h-10 px-3 text-sm gap-1.5",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  busy?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  busy = false,
  className,
  disabled,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cn(
        "press inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap select-none",
        "transition-[background-color,color,scale] duration-100 ease-out",
        "disabled:pointer-events-none disabled:opacity-40",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {busy ? <span className="spinner" aria-hidden /> : null}
      {children}
    </button>
  );
}
