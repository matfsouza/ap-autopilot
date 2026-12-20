import { describe, expect, it } from "vitest";
import {
  DecimalFormatError,
  formatQuantity,
  parseDecimalCentavos,
  parseQuantity,
  quantity,
} from "./decimal.js";

describe("parseDecimalCentavos", () => {
  it.each([
    ["1150.00", 115_000],
    ["1150.5", 115_050],
    ["0.01", 1],
    ["7", 700],
    [" 12.30 ", 1_230],
    ["9999999999999.99", 999_999_999_999_999],
  ])("parses %j", (value, expected) => {
    expect(parseDecimalCentavos(value)).toBe(expected);
  });

  it.each([
    "1,150.00",
    "1.150,00",
    "-1.00",
    "1.001",
    "",
    "1e3",
    "0x10",
    "NaN",
    "99999999999999.00",
  ])("rejects %j", (value) => {
    expect(() => parseDecimalCentavos(value)).toThrow(DecimalFormatError);
  });
});

describe("quantities", () => {
  it("parses NF-e quantities with up to four decimals", () => {
    expect(parseQuantity("10.0000")).toBe(100_000);
    expect(parseQuantity("2.5")).toBe(25_000);
    expect(parseQuantity("0.0001")).toBe(1);
  });

  it.each(["-1", "1.00001", "", "abc"])("rejects %j", (value) => {
    expect(() => parseQuantity(value)).toThrow(DecimalFormatError);
  });

  it("formats without trailing zeros", () => {
    expect(formatQuantity(quantity(100_000))).toBe("10");
    expect(formatQuantity(quantity(25_000))).toBe("2.5");
    expect(formatQuantity(quantity(1))).toBe("0.0001");
  });

  it.each([-1, 0.5, Number.NaN])("refuses %s as a raw quantity", (value) => {
    expect(() => quantity(value)).toThrow(DecimalFormatError);
  });
});
