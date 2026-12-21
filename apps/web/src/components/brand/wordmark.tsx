import { BrandMark } from "./brand-mark";

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <BrandMark className="size-7" />
      <span className="text-[0.9375rem] leading-none font-semibold tracking-[-0.01em] text-ink">
        AP Autopilot
      </span>
    </span>
  );
}
