import { describe, expect, it } from "vitest";
import { MoneyError, addMoney, centavos, formatBRL, parseBRL, withinTolerance } from "./money.js";

describe("centavos", () => {
  it("accepts non-negative safe integers", () => {
    expect(centavos(0)).toBe(0);
    expect(centavos(115_000)).toBe(115_000);
  });

  it.each([1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("rejects %s", (value) => {
    expect(() => centavos(value)).toThrow(MoneyError);
  });
});

describe("parseBRL", () => {
  it.each([
    ["R$ 1.150,00", 115_000],
    ["1.150,00", 115_000],
    ["1150,00", 115_000],
    ["1150,5", 115_050],
    ["1150", 115_000],
    ["0,01", 1],
    ["r$1.000.000,99", 100_000_099],
  ])("parses %s as %i centavos", (input, expected) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it.each(["", "abc", "1,150.00", "1.15,00", "10,999", "-10,00", "1.1500,00"])(
    "rejects %j",
    (input) => {
      expect(() => parseBRL(input)).toThrow(MoneyError);
    },
  );

  it("avoids the classic floating-point error (0.1 + 0.2)", () => {
    expect(addMoney(parseBRL("0,10"), parseBRL("0,20"))).toBe(parseBRL("0,30"));
  });
});

describe("formatBRL", () => {
  it.each([
    [0, "R$ 0,00"],
    [1, "R$ 0,01"],
    [115_000, "R$ 1.150,00"],
    [100_000_099, "R$ 1.000.000,99"],
  ])("formats %i as %s", (value, expected) => {
    expect(formatBRL(centavos(value))).toBe(expected);
  });

  it("round-trips with parseBRL", () => {
    for (const value of [0, 7, 99, 100, 123_456, 98_765_432_101]) {
      expect(parseBRL(formatBRL(centavos(value)))).toBe(value);
    }
  });
});

describe("withinTolerance (three-way match)", () => {
  const po = centavos(100_000); // R$ 1.000,00

  it("accepts a difference inside the tolerance", () => {
    expect(withinTolerance(centavos(102_000), po, 200)).toBe(true); // +2% with 2% tolerance
    expect(withinTolerance(centavos(98_000), po, 200)).toBe(true); // -2%
  });

  it("rejects a difference above the tolerance", () => {
    expect(withinTolerance(centavos(102_001), po, 200)).toBe(false);
    expect(withinTolerance(centavos(115_000), po, 200)).toBe(false); // the R$ 1.150 example
  });

  it("with zero tolerance requires an exact match", () => {
    expect(withinTolerance(po, po, 0)).toBe(true);
    expect(withinTolerance(centavos(100_001), po, 0)).toBe(false);
  });
});
