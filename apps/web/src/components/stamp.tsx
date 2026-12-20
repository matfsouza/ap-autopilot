import { cn } from "@/lib/cn";

type Tone = "ok" | "stamp" | "pen";

const tones: Record<Tone, string> = {
  ok: "text-ok border-ok",
  stamp: "text-stamp border-stamp",
  pen: "text-pen border-pen",
};

interface StampProps {
  label: string;
  detail?: string | undefined;
  tone?: Tone;
  animate?: boolean;
  className?: string;
}

/** The rubber stamp an approver would have pressed on paper. */
export function Stamp({ label, detail, tone = "ok", animate = true, className }: StampProps) {
  return (
    <span
      className={cn(
        "stamp inline-flex flex-col items-center rounded-md border-[2.5px] px-3 py-1 leading-none uppercase",
        tones[tone],
        animate && "stamp-land",
        className,
      )}
    >
      <span className="text-sm font-black tracking-[0.12em]">{label}</span>
      {detail ? (
        <span className="mt-1 font-mono text-[0.625rem] tracking-normal normal-case opacity-80">
          {detail}
        </span>
      ) : null}
    </span>
  );
}
