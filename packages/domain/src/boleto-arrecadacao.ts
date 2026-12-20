import { BoletoError } from "./boleto-error.js";
import { mod10, mod11Remainder } from "./check-digits.js";
import { centavos, type Centavos } from "./money.js";

export interface BoletoArrecadacao {
  readonly kind: "arrecadacao";
  readonly linhaDigitavel: string;
  readonly barcode: string;
  /** 1 prefeituras, 2 saneamento, 3 energia e gás, 4 telecom, 5 órgãos governamentais, 6 empresas (CNPJ), 7 trânsito, 9 uso exclusivo do banco */
  readonly segment: string;
  /** null when the value field carries a reference quantity instead of reais (value id 7 or 9). */
  readonly amount: Centavos | null;
  readonly issuerId: string;
}

function checkDigitFor(valueReference: string): (digits: string) => number {
  if (valueReference === "6" || valueReference === "7") return mod10;
  if (valueReference === "8" || valueReference === "9") {
    return (digits) => {
      const remainder = mod11Remainder(digits);
      return remainder < 2 ? 0 : 11 - remainder;
    };
  }
  throw new BoletoError("bad_value_reference", `Unknown value reference "${valueReference}"`);
}

export function parseArrecadacao(linha: string): BoletoArrecadacao {
  const valueReference = linha[2] ?? "";
  const digit = checkDigitFor(valueReference);
  const blocks = [0, 1, 2, 3].map((i) => linha.slice(i * 12, i * 12 + 12));
  blocks.forEach((block, index) => {
    if (String(digit(block.slice(0, 11))) !== block[11]) {
      throw new BoletoError("field_check_digit", `Check digit of block ${index + 1} is wrong`);
    }
  });
  const barcode = blocks.map((block) => block.slice(0, 11)).join("");
  if (String(digit(barcode.slice(0, 3) + barcode.slice(4))) !== barcode[3]) {
    throw new BoletoError("general_check_digit", "General check digit is wrong");
  }
  const segment = barcode.slice(1, 2);
  const effective = valueReference === "6" || valueReference === "8";
  const value = Number(barcode.slice(4, 15));
  return {
    kind: "arrecadacao",
    linhaDigitavel: linha,
    barcode,
    segment,
    amount: effective && value > 0 ? centavos(value) : null,
    issuerId: segment === "6" ? barcode.slice(15, 23) : barcode.slice(15, 19),
  };
}
