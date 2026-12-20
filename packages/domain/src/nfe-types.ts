import type { LocalDate } from "./calendar.js";
import type { Quantity } from "./decimal.js";
import type { Centavos } from "./money.js";

export interface NfeParty {
  readonly cnpj?: string;
  readonly cpf?: string;
  readonly name: string;
  readonly tradeName?: string;
  readonly stateRegistration?: string;
}

export interface NfeItem {
  readonly line: number;
  readonly code: string;
  readonly description: string;
  readonly ncm?: string;
  readonly cfop?: string;
  readonly unit: string;
  readonly quantity: Quantity;
  readonly total: Centavos;
}

export interface NfeInstallment {
  readonly number: string;
  readonly dueDate: LocalDate;
  readonly amount: Centavos;
}

export interface NfeTotals {
  readonly products: Centavos;
  readonly freight: Centavos;
  readonly discount: Centavos;
  readonly invoice: Centavos;
}

export interface NfeProtocol {
  readonly status: string;
  readonly protocolNumber?: string;
  readonly receivedAt?: string;
}

export interface ParsedNfe {
  readonly chaveAcesso: string;
  readonly model: string;
  readonly series: string;
  readonly number: string;
  readonly issuedAt: string;
  readonly issueDate: LocalDate;
  readonly issuer: NfeParty;
  readonly recipient?: NfeParty;
  readonly items: readonly NfeItem[];
  readonly totals: NfeTotals;
  readonly installments: readonly NfeInstallment[];
  readonly paymentMethods: readonly string[];
  readonly protocol?: NfeProtocol;
}

export type NfeErrorCode =
  "unsafe_xml" | "malformed_xml" | "not_nfe" | "missing_field" | "invalid_value" | "inconsistent";

export class NfeParseError extends Error {
  override name = "NfeParseError";

  constructor(
    readonly code: NfeErrorCode,
    message: string,
  ) {
    super(message);
  }
}
