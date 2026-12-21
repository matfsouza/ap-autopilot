import { cn } from "@/lib/cn";

/**
 * Asset slot for the product mark. The final artwork is still being drawn;
 * when it lands, replace the SVG below (or render an <img> from src/assets)
 * and keep the component's name and square box so every caller stays put.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="7" fill="var(--ink)" />
      <path
        d="M9 21.5 14.2 9h3.6L23 21.5h-3.4l-1-2.6h-5.3l-1 2.6Zm5.3-5.4h3.3L16 11.9Z"
        fill="var(--paper)"
      />
      <rect x="9" y="23.5" width="14" height="1.6" rx=".8" fill="var(--tag-peach-dot)" />
    </svg>
  );
}
