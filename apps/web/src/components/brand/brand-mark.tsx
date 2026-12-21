import { cn } from "@/lib/cn";

const LOGO = `${import.meta.env.BASE_URL}brand/logo.svg#art`;

/**
 * The product mark: a smiling, torn-off receipt on a soft yellow blob.
 * Ink follows currentColor, the sheet takes --paper and the blob --mark-blob,
 * so the mark retints with the theme.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("shrink-0 text-ink", className)} aria-hidden>
      <use href={LOGO} />
    </svg>
  );
}
