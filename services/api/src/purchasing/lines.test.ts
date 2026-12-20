import { describe, expect, it } from "vitest";
import { fromDb, lineTotal, parse, toDb } from "./lines.js";

describe("purchase order lines", () => {
  it("multiplies fractional quantities without floating point drift", () => {
    expect(lineTotal(parse("3"), 1_999)).toBe(5_997);
    expect(lineTotal(parse("0.1"), 3)).toBe(0);
    expect(lineTotal(parse("2.5"), 3)).toBe(8);
    expect(lineTotal(parse("1.0003"), 1_000_000)).toBe(1_000_300);
  });

  it("survives quantities that would overflow a double when multiplied", () => {
    expect(lineTotal(parse("99999999999.9999"), 1)).toBe(100_000_000_000);
  });

  it("round-trips through the numeric column", () => {
    for (const q of ["1", "12.5", "0.0001", "1234.5678"]) {
      expect(fromDb(toDb(parse(q)))).toBe(parse(q));
    }
  });
});
