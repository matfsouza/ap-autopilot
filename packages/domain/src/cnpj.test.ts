import { describe, expect, it } from "vitest";
import { formatCnpj, isValidCnpj, normalizeCnpj } from "./cnpj.js";

describe("normalizeCnpj", () => {
  it("strips punctuation and uppercases", () => {
    expect(normalizeCnpj("12.abc.345/01de-35")).toBe("12ABC34501DE35");
    expect(normalizeCnpj(" 11.222.333/0001-81 ")).toBe("11222333000181");
  });
});

describe("isValidCnpj", () => {
  it.each(["11.222.333/0001-81", "11222333000181", "45.997.418/0001-53"])(
    "accepts the numeric CNPJ %s",
    (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(true);
    },
  );

  it("accepts the alphanumeric CNPJ from the Receita Federal example", () => {
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("12abc34501de35")).toBe(true);
  });

  it.each([
    ["wrong first check digit", "11.222.333/0001-91"],
    ["wrong second check digit", "11.222.333/0001-80"],
    ["too short", "1122233300018"],
    ["too long", "112223330001811"],
    ["letters in the check digits", "12ABC34501DEAB"],
    ["all digits equal", "11.111.111/1111-11"],
    ["all zeros", "00000000000000"],
    ["empty", ""],
  ])("rejects %s", (_reason, cnpj) => {
    expect(isValidCnpj(cnpj)).toBe(false);
  });
});

describe("formatCnpj", () => {
  it("formats numeric and alphanumeric CNPJs", () => {
    expect(formatCnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatCnpj("12abc34501de35")).toBe("12.ABC.345/01DE-35");
  });

  it("throws on an invalid CNPJ", () => {
    expect(() => formatCnpj("11222333000180")).toThrow();
  });
});
