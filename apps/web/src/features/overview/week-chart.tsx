import type { DayMetrics } from "@/api/types";
import { weekday } from "@/lib/format";
import { useWidth } from "@/lib/use-width";

const MAX_W = 640;
const H = 200;
const PAD = { top: 22, bottom: 34, left: 8, right: 8 };
const LEGEND = [
  { label: "Aprovadas", color: "var(--tag-mint-dot)" },
  { label: "Bloqueadas", color: "var(--tag-red-dot)" },
  { label: "Demais", color: "var(--tag-gray)" },
];

function niceMax(value: number) {
  const step = value <= 10 ? 2 : value <= 30 ? 5 : 10;
  return Math.max(step, Math.ceil(value / step) * step);
}

export function WeekChart({ days }: { days: DayMetrics[] }) {
  const [plot, width] = useWidth<HTMLDivElement>();
  // Below its natural size the chart is redrawn, not shrunk, so labels stay readable.
  const W = Math.min(MAX_W, width || MAX_W);
  const max = niceMax(Math.max(...days.map((day) => day.received), 1));
  const plotH = H - PAD.top - PAD.bottom;
  const slot = (W - PAD.left - PAD.right) / days.length;
  const barW = Math.min(44, slot * 0.56);
  const y = (value: number) => (value / max) * plotH;
  const ticks = [0, max / 2, max];

  return (
    <figure className="rounded-lg border border-rule bg-sheet p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-semibold">Últimos 7 dias</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
          {LEGEND.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-sm" style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </span>
      </figcaption>
      <div ref={plot} className="mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-labelledby="week-desc"
        >
          <desc id="week-desc">
            {days
              .map(
                (day) =>
                  `${weekday(day.date)}: ${day.received} recebidas, ${day.approved} aprovadas, ${day.blocked} bloqueadas`,
              )
              .join("; ")}
          </desc>
          {ticks.map((tick) => (
            <line
              key={tick}
              x1={PAD.left}
              x2={W - PAD.right}
              y1={PAD.top + plotH - y(tick)}
              y2={PAD.top + plotH - y(tick)}
              stroke="var(--rule)"
              strokeDasharray={tick === 0 ? undefined : "2 4"}
            />
          ))}
          {days.map((day, index) => {
            const x = PAD.left + slot * index + (slot - barW) / 2;
            const base = PAD.top + plotH;
            const approvedH = y(day.approved);
            const blockedH = y(day.blocked);
            const restH = Math.max(0, y(day.received) - approvedH - blockedH);
            const today = index === days.length - 1;
            return (
              <g key={day.date} className="bar-grow" style={{ animationDelay: `${index * 30}ms` }}>
                <rect
                  x={x}
                  y={base - approvedH}
                  width={barW}
                  height={approvedH}
                  fill="var(--tag-mint-dot)"
                  rx={3}
                />
                <rect
                  x={x}
                  y={base - approvedH - blockedH}
                  width={barW}
                  height={blockedH}
                  fill="var(--tag-red-dot)"
                />
                <rect
                  x={x}
                  y={base - approvedH - blockedH - restH}
                  width={barW}
                  height={restH}
                  fill="var(--tag-gray)"
                  rx={3}
                />
                <text
                  x={x + barW / 2}
                  y={base - y(day.received) - 7}
                  textAnchor="middle"
                  className="tnum fill-ink text-[11px] font-semibold"
                >
                  {day.received}
                </text>
                <text
                  x={x + barW / 2}
                  y={H - 12}
                  textAnchor="middle"
                  className={
                    today ? "fill-ink text-[11px] font-semibold" : "fill-ink-3 text-[11px]"
                  }
                >
                  {today ? "hoje" : weekday(day.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
