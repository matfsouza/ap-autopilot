import { addDays, daysBetween, localDate, type LocalDate } from "./calendar.js";

const FIRST_CYCLE_BASE = localDate("1997-10-07");
// FEBRABAN ran out of factors on 2025-02-21 (factor 9999) and restarted at 1000 the next day.
const SECOND_CYCLE_START = localDate("2025-02-22");

/**
 * Converts a due-date factor to a date. Each factor maps to two dates about 24.6 years
 * apart, so the one closest to `referenceDate` wins. Without a reference the current
 * cycle is assumed, since every first-cycle boleto expired before the reset.
 */
export function dueDateFromFactor(factor: number, referenceDate?: LocalDate): LocalDate | null {
  if (factor === 0) return null;
  const first = addDays(FIRST_CYCLE_BASE, factor);
  const second = addDays(SECOND_CYCLE_START, factor - 1000);
  if (factor < 1000 || referenceDate === undefined) return factor < 1000 ? first : second;
  const distance = (date: LocalDate): number => Math.abs(daysBetween(referenceDate, date));
  return distance(first) < distance(second) ? first : second;
}

export function factorFromDueDate(date: LocalDate): number {
  if (daysBetween(SECOND_CYCLE_START, date) >= 0) {
    const factor = 1000 + daysBetween(SECOND_CYCLE_START, date);
    if (factor > 9999) throw new RangeError(`No due-date factor for ${date}`);
    return factor;
  }
  const factor = daysBetween(FIRST_CYCLE_BASE, date);
  if (factor < 1000) throw new RangeError(`No due-date factor for ${date}`);
  return factor;
}
