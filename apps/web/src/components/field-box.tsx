import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface FieldBoxProps {
  label: string;
  children: ReactNode;
  mono?: boolean;
  className?: string;
}

/** A labelled cell in the style of a printed DANFE: tiny caption, value underneath. */
export function FieldBox({ label, children, mono, className }: FieldBoxProps) {
  return (
    <div className={cn("min-w-0 border-rule px-2.5 pt-1.5 pb-2", className)}>
      <div className="text-[0.625rem] leading-3 font-semibold tracking-[0.06em] text-ink-3 uppercase">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 truncate text-ink",
          mono ? "font-mono text-[0.8125rem]" : "font-medium",
        )}
      >
        {children}
      </div>
    </div>
  );
}
