export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="7" fill="var(--pen)" />
        <path
          d="M9 21.5 14.2 9h3.6L23 21.5h-3.4l-1-2.6h-5.3l-1 2.6Zm5.3-5.4h3.3L16 11.9Z"
          fill="var(--pen-ink)"
        />
        <rect x="9" y="23.5" width="14" height="1.6" rx=".8" fill="var(--stamp)" />
      </svg>
      <span className="text-[0.9375rem] leading-none font-semibold tracking-[-0.01em] text-ink">
        AP Autopilot
      </span>
    </span>
  );
}
