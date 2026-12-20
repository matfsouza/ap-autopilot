import { describe, expect, it } from "vitest";
import { mod10, mod11Remainder } from "./check-digits.js";

describe("mod10", () => {
  it.each([
    ["001905009", 5],
    ["4014481606", 9],
    ["0680935031", 4],
    ["0", 0],
  ])("computes the digit of %s", (digits, expected) => {
    expect(mod10(digits)).toBe(expected);
  });
});

describe("mod11Remainder", () => {
  it("weights 2..9 from the right and wraps", () => {
    expect(mod11Remainder("1")).toBe(2);
    expect(mod11Remainder("111111111")).toBe((2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 2) % 11);
  });
});
