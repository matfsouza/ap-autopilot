import { describe, expect, it } from "vitest";
import {
  InvalidDateError,
  addDays,
  daysBetween,
  isLocalDate,
  localDate,
  localDateFromIso,
  toLocalDate,
} from "./calendar.js";

describe("localDate", () => {
  it.each(["2026-12-20", "2024-02-29", "1997-10-07"])("accepts %s", (value) => {
    expect(localDate(value)).toBe(value);
  });

  it.each(["2025-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "20/12/2026", "", "2026-1-1"])(
    "rejects %j",
    (value) => {
      expect(isLocalDate(value)).toBe(false);
      expect(() => localDate(value)).toThrow(InvalidDateError);
    },
  );
});

describe("date arithmetic", () => {
  it("adds days across months, years and leap days", () => {
    expect(addDays(localDate("2024-02-28"), 1)).toBe("2024-02-29");
    expect(addDays(localDate("2026-12-31"), 1)).toBe("2027-01-01");
    expect(addDays(localDate("2026-03-01"), -1)).toBe("2026-02-28");
  });

  it("refuses fractional days", () => {
    expect(() => addDays(localDate("2026-01-01"), 1.5)).toThrow(InvalidDateError);
  });

  it("counts days between dates", () => {
    expect(daysBetween(localDate("1997-10-07"), localDate("2025-02-21"))).toBe(9999);
    expect(daysBetween(localDate("2026-01-10"), localDate("2026-01-01"))).toBe(-9);
  });
});

describe("toLocalDate", () => {
  it("uses Brasília time, so 01:00 UTC is still the previous day", () => {
    expect(toLocalDate(new Date("2026-12-21T01:00:00Z"))).toBe("2026-12-20");
    expect(toLocalDate(new Date("2026-12-21T03:00:00Z"))).toBe("2026-12-21");
  });

  it("takes another offset when asked", () => {
    expect(toLocalDate(new Date("2026-12-21T01:00:00Z"), 0)).toBe("2026-12-21");
  });

  it("refuses an invalid Date", () => {
    expect(() => toLocalDate(new Date("nope"))).toThrow(InvalidDateError);
  });
});

describe("localDateFromIso", () => {
  it("takes the calendar part of an NF-e timestamp", () => {
    expect(localDateFromIso("2026-12-20T10:15:00-03:00")).toBe("2026-12-20");
  });
});
