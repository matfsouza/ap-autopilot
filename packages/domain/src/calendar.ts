declare const localDateBrand: unique symbol;
export type LocalDate = string & { readonly [localDateBrand]: true };

export class InvalidDateError extends Error {
  override name = "InvalidDateError";
}

const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const BRASILIA_OFFSET_MINUTES = -180;

export function isLocalDate(value: string): value is LocalDate {
  const match = SHAPE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function localDate(value: string): LocalDate {
  if (!isLocalDate(value)) {
    throw new InvalidDateError(`Not a calendar date (YYYY-MM-DD): "${value.slice(0, 40)}"`);
  }
  return value;
}

function toEpochDay(date: LocalDate): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

function fromEpochDay(day: number): LocalDate {
  return new Date(day * DAY_MS).toISOString().slice(0, 10) as LocalDate;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isSafeInteger(days)) {
    throw new InvalidDateError(`Days must be an integer, got ${days}`);
  }
  return fromEpochDay(toEpochDay(date) + days);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

// Brazil dropped daylight saving in 2019, so a fixed UTC-3 is correct for "today" in Brasília.
export function toLocalDate(instant: Date, offsetMinutes = BRASILIA_OFFSET_MINUTES): LocalDate {
  if (Number.isNaN(instant.getTime())) {
    throw new InvalidDateError("Invalid Date instance");
  }
  return new Date(instant.getTime() + offsetMinutes * 60_000)
    .toISOString()
    .slice(0, 10) as LocalDate;
}

// Accepts "2026-12-20" and NF-e/ISO timestamps such as "2026-12-20T10:15:00-03:00".
export function localDateFromIso(value: string): LocalDate {
  return localDate(value.slice(0, 10));
}
