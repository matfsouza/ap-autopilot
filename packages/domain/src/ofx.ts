import { localDate, type LocalDate } from "./calendar.js";
import { centavos, type Centavos } from "./money.js";
import { decodeXmlText } from "./xml-fields.js";

export interface BankTransaction {
  readonly fitId: string;
  readonly type: string;
  readonly direction: "debit" | "credit";
  readonly amount: Centavos;
  readonly postedOn: LocalDate;
  readonly name?: string;
  readonly memo?: string;
  readonly checkNumber?: string;
}

export interface OfxStatement {
  readonly bankId?: string;
  readonly accountId?: string;
  readonly currency?: string;
  readonly transactions: readonly BankTransaction[];
}

export class OfxParseError extends Error {
  override name = "OfxParseError";
}

export const MAX_OFX_CHARS = 5_000_000;

const AMOUNT = /^([+-]?)(\d{1,13})(?:[.,](\d{1,2}))?$/;

// OFX 1.x is SGML and leaves leaf tags open (<TRNAMT>-10.00); 2.x closes them. Reading a
// value up to the next "<" handles both without an XML parser.
function field(block: string, tag: string): string | undefined {
  const match = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  const value = match?.[1]?.trim();
  return value === undefined || value === "" ? undefined : decodeXmlText(value);
}

function parseAmount(
  value: string,
  fitId: string,
): { direction: "debit" | "credit"; amount: Centavos } {
  const match = AMOUNT.exec(value.replace(/\s/g, ""));
  if (!match) throw new OfxParseError(`Transaction ${fitId} has an invalid amount`);
  const [, sign, units = "0", fraction = ""] = match;
  return {
    direction: sign === "-" ? "debit" : "credit",
    amount: centavos(Number(units) * 100 + Number(fraction.padEnd(2, "0"))),
  };
}

function parseDate(value: string, fitId: string): LocalDate {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(value);
  try {
    return localDate(match ? `${match[1]}-${match[2]}-${match[3]}` : "");
  } catch {
    throw new OfxParseError(`Transaction ${fitId} has an invalid DTPOSTED`);
  }
}

function transaction(block: string, index: number): BankTransaction {
  const fitId = field(block, "FITID") ?? `#${index + 1}`;
  const rawAmount = field(block, "TRNAMT");
  const rawDate = field(block, "DTPOSTED");
  if (rawAmount === undefined || rawDate === undefined) {
    throw new OfxParseError(`Transaction ${fitId} is missing TRNAMT or DTPOSTED`);
  }
  const name = field(block, "NAME");
  const memo = field(block, "MEMO");
  const checkNumber = field(block, "CHECKNUM");
  return {
    fitId,
    type: (field(block, "TRNTYPE") ?? "OTHER").toUpperCase(),
    ...parseAmount(rawAmount, fitId),
    postedOn: parseDate(rawDate, fitId),
    ...(name !== undefined && { name }),
    ...(memo !== undefined && { memo }),
    ...(checkNumber !== undefined && { checkNumber }),
  };
}

export function parseOfxStatement(text: string): OfxStatement {
  if (text.length > MAX_OFX_CHARS) throw new OfxParseError("OFX file is too large");
  if (!/<OFX>/i.test(text)) throw new OfxParseError("Not an OFX file (no <OFX> element)");
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new OfxParseError("OFX with DOCTYPE is not accepted");

  const blocks = [...text.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)].map((m) => m[1] ?? "");
  // FITID is unique per account; overlapping statements repeat transactions.
  const seen = new Set<string>();
  const transactions = blocks.map(transaction).filter((tx) => {
    if (seen.has(tx.fitId)) return false;
    seen.add(tx.fitId);
    return true;
  });

  const account = /<BANKACCTFROM>([\s\S]*?)<\/BANKACCTFROM>/i.exec(text)?.[1] ?? "";
  const bankId = field(account, "BANKID");
  const accountId = field(account, "ACCTID");
  const currency = field(text, "CURDEF");
  return {
    ...(bankId !== undefined && { bankId }),
    ...(accountId !== undefined && { accountId }),
    ...(currency !== undefined && { currency }),
    transactions,
  };
}

export function parseOfx(text: string): BankTransaction[] {
  return [...parseOfxStatement(text).transactions];
}
