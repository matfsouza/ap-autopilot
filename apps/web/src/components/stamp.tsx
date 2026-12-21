import { cn } from "@/lib/cn";

type Tone = "ok" | "stamp" | "pen";

const tones: Record<Tone, string> = {
  ok: "text-ok",
  stamp: "text-stamp",
  pen: "text-pen",
};

interface StampProps {
  label: string;
  detail?: string | undefined;
  tone?: Tone;
  animate?: boolean;
  className?: string;
}

/** A pen stroke that draws itself under a word. */
export function InkUnderline({
  animate = true,
  className,
}: {
  animate?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 10"
      preserveAspectRatio="none"
      aria-hidden
      className={cn("block h-2 w-full overflow-visible", className)}
    >
      <path
        d="M2 6.5C22 3.2 48 2.6 70 4.1c16 1 32 2.4 48-.6"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className={cn(animate && "ink-draw")}
      />
    </svg>
  );
}

/**
 * The decision written down by hand: the word, underlined with a pen stroke
 * that draws on when the decision is fresh.
 */
export function Stamp({ label, detail, tone = "ok", animate = true, className }: StampProps) {
  return (
    <span className={cn("inline-flex flex-col items-center leading-none", tones[tone], className)}>
      <span className={cn("font-hand text-[1.75rem] font-semibold", animate && "ink-in")}>
        {label}
      </span>
      <InkUnderline animate={animate} className="-mt-0.5" />
      {detail ? <span className="mt-1 text-xs text-ink-3">{detail}</span> : null}
    </span>
  );
}
