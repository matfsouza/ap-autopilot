import { formatCnpj } from "@ap/domain/cnpj";
import { centavos, formatBRL } from "@ap/domain/money";

const TIME_ZONE = "America/Sao_Paulo";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, dateStyle: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short" });
const relativeFmt = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto", style: "short" });
const percentFmt = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const integerFmt = new Intl.NumberFormat("pt-BR");
const usdFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

export function money(value: number): string {
  return formatBRL(centavos(value));
}

const compactBrlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** "R$ 50 mil": for limits and labels where the exact centavos don't matter. */
export function moneyShort(value: number): string {
  return compactBrlFmt.format(Math.round(centavos(value) / 100));
}

export function cnpj(value: string): string {
  try {
    return formatCnpj(value);
  } catch {
    return value;
  }
}

/** Date-only strings ("2026-12-20") are calendar dates, not instants. */
export function date(value: string | null): string {
  if (!value) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.exec(value);
  if (dateOnly) {
    const [y, m, d] = value.split("-");
    return `${d}/${m}/${y}`;
  }
  return dateFmt.format(new Date(value));
}

export function dateTime(value: string): string {
  return dateTimeFmt.format(new Date(value)).replace(",", "");
}

export function time(value: string): string {
  return timeFmt.format(new Date(value));
}

export function weekday(isoDate: string): string {
  return weekdayFmt.format(new Date(`${isoDate}T12:00:00Z`)).replace(".", "");
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

export function relative(value: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 45) return "agora";
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relativeFmt.format(Math.round(seconds / size), unit);
  }
  return relativeFmt.format(Math.round(seconds / 60), "minute");
}

export function percent(ratio: number): string {
  return percentFmt.format(ratio);
}

export function integer(value: number): string {
  return integerFmt.format(value);
}

export function usd(value: number): string {
  return usdFmt.format(value).replace("US$", "US$ ").replace(/\s+/, " ");
}

/** Days from `today` until a calendar date; negative when overdue. */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const target = Date.UTC(
    Number(isoDate.slice(0, 4)),
    Number(isoDate.slice(5, 7)) - 1,
    Number(isoDate.slice(8, 10)),
  );
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - base) / 86_400_000);
}
