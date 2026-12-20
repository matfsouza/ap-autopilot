import { bancarioGeneralCheckDigit } from "../../src/boleto.js";
import { mod10, mod11Remainder } from "../../src/check-digits.js";

export interface BancarioFixture {
  bank?: string;
  factor?: number;
  amount?: number;
  freeField?: string;
}

/** Builds a valid 47-digit linha digitável from its parts, the same way a bank would. */
export function buildLinhaDigitavel(fixture: BancarioFixture = {}): string {
  const bank = fixture.bank ?? "341";
  const factor = String(fixture.factor ?? 1500).padStart(4, "0");
  const amount = String(fixture.amount ?? 115_000).padStart(10, "0");
  const free = (fixture.freeField ?? "1091234567812345678901230").padEnd(25, "0").slice(0, 25);
  const withoutDv = `${bank}9${factor}${amount}${free}`;
  const dv = bancarioGeneralCheckDigit(withoutDv);
  const field1 = `${bank}9${free.slice(0, 5)}`;
  const field2 = free.slice(5, 15);
  const field3 = free.slice(15, 25);
  return `${field1}${mod10(field1)}${field2}${mod10(field2)}${field3}${mod10(field3)}${dv}${factor}${amount}`;
}

export interface ArrecadacaoFixture {
  segment?: string;
  valueReference?: "6" | "7" | "8" | "9";
  amount?: number;
  issuerId?: string;
}

export function buildArrecadacao(fixture: ArrecadacaoFixture = {}): string {
  const ref = fixture.valueReference ?? "6";
  const digit =
    ref === "6" || ref === "7"
      ? mod10
      : (digits: string): number => {
          const remainder = mod11Remainder(digits);
          return remainder < 2 ? 0 : 11 - remainder;
        };
  const amount = String(fixture.amount ?? 23_456).padStart(11, "0");
  const rest = (fixture.issuerId ?? "0123").padEnd(29, "7").slice(0, 29);
  const withoutDv = `8${fixture.segment ?? "3"}${ref}${amount}${rest}`;
  const dv = digit(withoutDv);
  const barcode = withoutDv.slice(0, 3) + String(dv) + withoutDv.slice(3);
  return [0, 1, 2, 3]
    .map((i) => barcode.slice(i * 11, i * 11 + 11))
    .map((block) => `${block}${digit(block)}`)
    .join("");
}
