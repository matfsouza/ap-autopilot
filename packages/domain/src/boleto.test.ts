import { describe, expect, it } from "vitest";
import { buildArrecadacao, buildLinhaDigitavel } from "../test/support/boleto-builder.js";
import {
  BoletoError,
  dueDateFromFactor,
  factorFromDueDate,
  isValidLinhaDigitavel,
  linhaDigitavelToBarcode,
  parseLinhaDigitavel,
  type BoletoErrorCode,
} from "./boleto.js";
import { localDate } from "./calendar.js";
import { mod10 } from "./check-digits.js";

// Banco do Brasil's published sample: R$ 1,00 due 2007-12-31 (factor 3737, first cycle).
const BB_SAMPLE = "00190.50095 40144.816069 06809.350314 3 37370000000100";

function expectBoletoError(linha: string, code: BoletoErrorCode): void {
  try {
    parseLinhaDigitavel(linha);
  } catch (error) {
    expect(error).toBeInstanceOf(BoletoError);
    expect((error as BoletoError).code).toBe(code);
    return;
  }
  throw new Error("expected parseLinhaDigitavel to throw");
}

describe("parseLinhaDigitavel (bancário)", () => {
  it("reads the bank's published sample", () => {
    const boleto = parseLinhaDigitavel(BB_SAMPLE, { referenceDate: localDate("2007-12-01") });
    expect(boleto).toMatchObject({
      kind: "bancario",
      bankCode: "001",
      currencyCode: "9",
      dueDateFactor: 3737,
      dueDate: "2007-12-31",
      amount: 100,
      barcode: "00193373700000001000500940144816060680935031",
    });
  });

  it("reads amount, bank and due date from a generated boleto", () => {
    const linha = buildLinhaDigitavel({ bank: "237", factor: 1000, amount: 115_000 });
    expect(parseLinhaDigitavel(linha)).toMatchObject({
      bankCode: "237",
      amount: 115_000,
      dueDate: "2025-02-22",
    });
  });

  it("treats amount zero as an open amount and factor zero as no due date", () => {
    const boleto = parseLinhaDigitavel(buildLinhaDigitavel({ factor: 0, amount: 0 }));
    expect(boleto).toMatchObject({ amount: null, dueDate: null });
  });

  it("reads the largest amount a boleto can carry", () => {
    const boleto = parseLinhaDigitavel(buildLinhaDigitavel({ amount: 9_999_999_999 }));
    expect(boleto.amount).toBe(9_999_999_999);
  });

  it("accepts the usual punctuation and spacing", () => {
    const linha = buildLinhaDigitavel();
    const pretty = `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21)}`;
    expect(isValidLinhaDigitavel(pretty)).toBe(true);
  });

  it("round-trips the barcode the general digit is computed on", () => {
    const linha = buildLinhaDigitavel();
    const barcode = linhaDigitavelToBarcode(linha);
    expect(barcode).toHaveLength(44);
    expect(barcode.slice(9, 19)).toBe("0000115000");
  });

  it.each([1, 2, 3] as const)("rejects a wrong check digit in field %i", (field) => {
    const linha = buildLinhaDigitavel();
    const position = [9, 20, 31][field - 1] ?? 0;
    const broken =
      linha.slice(0, position) +
      String((Number(linha[position]) + 1) % 10) +
      linha.slice(position + 1);
    expectBoletoError(broken, "field_check_digit");
  });

  it("rejects a boleto whose amount was edited (only the general digit catches it)", () => {
    const linha = buildLinhaDigitavel({ amount: 115_000 });
    expectBoletoError(linha.slice(0, 37) + "0000915000", "general_check_digit");
  });

  it("rejects a boleto whose due date was pushed forward", () => {
    const linha = buildLinhaDigitavel({ factor: 1500 });
    expectBoletoError(linha.slice(0, 33) + "1600" + linha.slice(37), "general_check_digit");
  });

  it("rejects a currency other than reais", () => {
    const linha = buildLinhaDigitavel();
    expectBoletoError(`${linha.slice(0, 3)}0${linha.slice(4)}`, "bad_currency");
  });

  it.each(["", "123", "0".repeat(46), "1".repeat(49), "abc".repeat(16), "9".repeat(10_000)])(
    "rejects input of the wrong shape (%#)",
    (linha) => {
      expect(isValidLinhaDigitavel(linha)).toBe(false);
    },
  );
});

describe("due-date factor", () => {
  it("restarts at 1000 on 2025-02-22", () => {
    expect(dueDateFromFactor(9999, localDate("2025-02-01"))).toBe("2025-02-21");
    expect(dueDateFromFactor(1000)).toBe("2025-02-22");
    expect(dueDateFromFactor(1001)).toBe("2025-02-23");
  });

  it("picks the cycle closest to the reference date", () => {
    expect(dueDateFromFactor(1000, localDate("2000-06-01"))).toBe("2000-07-03");
    expect(dueDateFromFactor(1000, localDate("2025-01-01"))).toBe("2025-02-22");
    expect(dueDateFromFactor(3737, localDate("2026-12-20"))).toBe("2032-08-21");
  });

  it("keeps factors below 1000 in the first cycle", () => {
    expect(dueDateFromFactor(1)).toBe("1997-10-08");
  });

  it("converts dates back to factors in both cycles", () => {
    expect(factorFromDueDate(localDate("2025-02-21"))).toBe(9999);
    expect(factorFromDueDate(localDate("2025-02-22"))).toBe(1000);
    expect(factorFromDueDate(localDate("2026-12-20"))).toBe(1666);
    expect(factorFromDueDate(localDate("2007-12-31"))).toBe(3737);
  });

  it("has no factor for dates outside both cycles", () => {
    expect(() => factorFromDueDate(localDate("1998-01-01"))).toThrow(RangeError);
    expect(() => factorFromDueDate(localDate("2049-10-14"))).toThrow(RangeError);
  });
});

describe("parseLinhaDigitavel (arrecadação)", () => {
  it("reads a utility bill with mod 10 digits", () => {
    const boleto = parseLinhaDigitavel(buildArrecadacao({ segment: "3", amount: 23_456 }));
    expect(boleto).toMatchObject({
      kind: "arrecadacao",
      segment: "3",
      amount: 23_456,
      issuerId: "0123",
    });
  });

  it("reads a mod 11 bill issued under a CNPJ (segment 6)", () => {
    const linha = buildArrecadacao({ segment: "6", valueReference: "8", issuerId: "11222333" });
    expect(parseLinhaDigitavel(linha)).toMatchObject({ segment: "6", issuerId: "11222333" });
  });

  it("does not read a reference quantity as money", () => {
    expect(parseLinhaDigitavel(buildArrecadacao({ valueReference: "7" })).amount).toBeNull();
    expect(parseLinhaDigitavel(buildArrecadacao({ valueReference: "9" })).amount).toBeNull();
  });

  it("rejects a block with a wrong check digit", () => {
    const linha = buildArrecadacao();
    const broken = linha.slice(0, 11) + String((Number(linha[11]) + 1) % 10) + linha.slice(12);
    expectBoletoError(broken, "field_check_digit");
  });

  it("rejects an edited amount even when the block digit was recomputed", () => {
    const linha = buildArrecadacao({ amount: 23_456 });
    const body = `${linha.slice(0, 10)}9`;
    expectBoletoError(`${body}${mod10(body)}${linha.slice(12)}`, "general_check_digit");
  });

  it("rejects an unknown value reference", () => {
    expectBoletoError(`835${"0".repeat(45)}`, "bad_value_reference");
  });
});
