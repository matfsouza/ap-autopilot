import type { LocalDate } from "./calendar.js";
import { mod10, mod11Remainder } from "./check-digits.js";
import { dueDateFromFactor } from "./boleto-due-date.js";
import { centavos, type Centavos } from "./money.js";
import { parseArrecadacao, type BoletoArrecadacao } from "./boleto-arrecadacao.js";
import { BoletoError } from "./boleto-error.js";

export * from "./boleto-error.js";
export type { BoletoArrecadacao } from "./boleto-arrecadacao.js";
export { dueDateFromFactor, factorFromDueDate } from "./boleto-due-date.js";

export interface BoletoBancario {
  readonly kind: "bancario";
  readonly linhaDigitavel: string;
  readonly barcode: string;
  readonly bankCode: string;
  readonly currencyCode: string;
  readonly dueDateFactor: number;
  readonly dueDate: LocalDate | null;
  /** null when the boleto leaves the amount open to the payer. */
  readonly amount: Centavos | null;
  readonly freeField: string;
}

export type Boleto = BoletoBancario | BoletoArrecadacao;

export interface ParseBoletoOptions {
  /** Used to pick the right due-date cycle; pass the date the boleto was received. */
  readonly referenceDate?: LocalDate;
}

export function normalizeLinhaDigitavel(input: string): string {
  return input.replace(/[\s.-]/g, "");
}

export function bancarioGeneralCheckDigit(barcodeWithoutDv: string): number {
  const digit = 11 - mod11Remainder(barcodeWithoutDv);
  return digit === 0 || digit >= 10 ? 1 : digit;
}

function assertFieldDigits(linha: string): void {
  const fields: [string, string][] = [
    [linha.slice(0, 9), linha.slice(9, 10)],
    [linha.slice(10, 20), linha.slice(20, 21)],
    [linha.slice(21, 31), linha.slice(31, 32)],
  ];
  fields.forEach(([body, dv], index) => {
    if (String(mod10(body)) !== dv) {
      throw new BoletoError("field_check_digit", `Check digit of field ${index + 1} is wrong`);
    }
  });
}

export function linhaDigitavelToBarcode(linha: string): string {
  return (
    linha.slice(0, 4) +
    linha.slice(32, 33) +
    linha.slice(33, 47) +
    linha.slice(4, 9) +
    linha.slice(10, 20) +
    linha.slice(21, 31)
  );
}

function parseBancario(linha: string, options: ParseBoletoOptions): BoletoBancario {
  if (linha[3] !== "9") {
    throw new BoletoError("bad_currency", "Only boletos in reais (currency code 9) are accepted");
  }
  assertFieldDigits(linha);
  const barcode = linhaDigitavelToBarcode(linha);
  const expected = bancarioGeneralCheckDigit(barcode.slice(0, 4) + barcode.slice(5));
  if (String(expected) !== barcode[4]) {
    throw new BoletoError("general_check_digit", "General check digit is wrong");
  }
  const factor = Number(barcode.slice(5, 9));
  const amount = Number(barcode.slice(9, 19));
  return {
    kind: "bancario",
    linhaDigitavel: linha,
    barcode,
    bankCode: barcode.slice(0, 3),
    currencyCode: barcode.slice(3, 4),
    dueDateFactor: factor,
    dueDate: dueDateFromFactor(factor, options.referenceDate),
    amount: amount === 0 ? null : centavos(amount),
    freeField: barcode.slice(19),
  };
}

export function parseLinhaDigitavel(input: string, options: ParseBoletoOptions = {}): Boleto {
  const linha = normalizeLinhaDigitavel(input);
  if (/^\d{47}$/.test(linha)) return parseBancario(linha, options);
  if (/^8\d{47}$/.test(linha)) return parseArrecadacao(linha);
  throw new BoletoError("bad_length", "A linha digitável has 47 digits (bank) or 48 (utility)");
}

export function isValidLinhaDigitavel(input: string): boolean {
  try {
    parseLinhaDigitavel(input);
    return true;
  } catch (error) {
    if (error instanceof BoletoError) return false;
    throw error;
  }
}
