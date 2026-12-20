import { describe, expect, it } from "vitest";
import {
  InvalidChaveAcessoError,
  chaveAcessoCheckDigit,
  isValidChaveAcesso,
  normalizeChaveAcesso,
  parseChaveAcesso,
} from "./chave-acesso.js";

const CHAVE = "35261211222333000181550010000012341123456784";
const ALPHANUMERIC = "35261212ABC34501DE35550010000012341123456785";

describe("isValidChaveAcesso", () => {
  it("accepts a chave with the right mod 11 digit", () => {
    expect(isValidChaveAcesso(CHAVE)).toBe(true);
  });

  it("accepts a chave carrying an alphanumeric CNPJ", () => {
    expect(isValidChaveAcesso(ALPHANUMERIC)).toBe(true);
    expect(isValidChaveAcesso(ALPHANUMERIC.toLowerCase())).toBe(true);
  });

  it("accepts the NFe prefix used in the infNFe Id and grouped digits", () => {
    expect(isValidChaveAcesso(`NFe${CHAVE}`)).toBe(true);
    expect(isValidChaveAcesso(CHAVE.replace(/(\d{4})/g, "$1 "))).toBe(true);
  });

  it.each([
    ["wrong check digit", CHAVE.slice(0, 43) + "5"],
    ["one digit swapped", "35261211222333000181550010000012431123456784"],
    ["43 digits", CHAVE.slice(0, 43)],
    ["45 digits", `${CHAVE}0`],
    ["a letter outside the CNPJ", `X${CHAVE.slice(1)}`],
    ["empty", ""],
    ["a huge string", "1".repeat(100_000)],
  ])("rejects %s", (_reason, chave) => {
    expect(isValidChaveAcesso(chave)).toBe(false);
  });

  it("maps remainders 0 and 1 to check digit 0", () => {
    let base = "";
    for (let code = 0; code < 100; code++) {
      base = `3526121122233300018155001000001234${String(code).padStart(9, "0")}`;
      const remainder =
        [...base].reverse().reduce((sum, char, i) => sum + Number(char) * (2 + (i % 8)), 0) % 11;
      if (remainder < 2) break;
    }
    expect(chaveAcessoCheckDigit(base)).toBe(0);
    expect(isValidChaveAcesso(`${base}0`)).toBe(true);
  });
});

describe("parseChaveAcesso", () => {
  it("splits the chave into its fields", () => {
    expect(parseChaveAcesso(CHAVE)).toEqual({
      chave: CHAVE,
      uf: "35",
      issuedYearMonth: "2612",
      emitterCnpj: "11222333000181",
      model: "55",
      series: "001",
      number: "000001234",
      emissionType: "1",
      numericCode: "12345678",
      checkDigit: 4,
    });
  });

  it("throws a specific error and truncates hostile input in the message", () => {
    expect(() => parseChaveAcesso("abc")).toThrow(InvalidChaveAcessoError);
    try {
      parseChaveAcesso("9".repeat(5_000));
    } catch (error) {
      expect((error as Error).message.length).toBeLessThan(100);
    }
  });
});

describe("normalizeChaveAcesso", () => {
  it("removes the prefix, spaces, dots and dashes", () => {
    expect(normalizeChaveAcesso(" nfe3526-12.11 ")).toBe("35261211");
  });
});
