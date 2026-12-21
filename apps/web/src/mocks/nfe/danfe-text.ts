import { BoletoError, parseLinhaDigitavel } from "@ap/domain/boleto";
import { toLocalDate } from "@ap/domain/calendar";
import { isValidChaveAcesso, parseChaveAcesso } from "@ap/domain/chave-acesso";
import { MoneyError, parseBRL } from "@ap/domain/money";
import { SUPPLIERS } from "../data/suppliers";
import type { ReadInvoice } from "./intake";

const MONEY = /\d{1,3}(?:\.\d{3})*,\d{2}/;
const DATE = /(\d{2})\/(\d{2})\/(\d{4})/;

const isoFromBr = (match: RegExpExecArray | null) =>
  match ? `${match[3]}-${match[2]}-${match[1]}` : null;

/**
 * Chaves de acesso in the text, printed whole or in groups of four as a DANFE does.
 * Only exact 44-digit runs count, and only with a good check digit: sliding a window over
 * longer numbers would find a "valid" chave by chance about once in eleven tries.
 */
export function findChaves(text: string): string[] {
  const runs = text.match(/(?<!\d)\d{4}(?:[ .]?\d{4}){10}(?!\d)/g) ?? [];
  const found = runs.map((run) => run.replace(/\D/g, "")).filter(isValidChaveAcesso);
  return [...new Set(found)];
}

/** A bank boleto linha digitável (47 digits) with good check digits, if the text has one. */
export function findLinhaDigitavel(text: string): string | null {
  const runs = text.match(/\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}/g);
  for (const run of runs ?? []) {
    try {
      parseLinhaDigitavel(run);
      return run.replace(/\s+/g, " ").trim();
    } catch (error) {
      if (!(error instanceof BoletoError)) throw error;
    }
  }
  return null;
}

function amountAfter(text: string, label: RegExp): number | null {
  const at = label.exec(text);
  if (!at) return null;
  const match = MONEY.exec(text.slice(at.index + at[0].length, at.index + at[0].length + 120));
  if (!match) return null;
  try {
    return parseBRL(match[0]);
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

function dateAfter(text: string, label: RegExp): string | null {
  const at = label.exec(text);
  if (!at) return null;
  return isoFromBr(DATE.exec(text.slice(at.index + at[0].length, at.index + at[0].length + 80)));
}

/**
 * Reads what a DANFE's text layer reliably carries. The chave de acesso alone gives the
 * issuer CNPJ, model, series and number; the total and dates come from their labels.
 * Returns null when there is no valid chave: then the page is not a DANFE we can trust.
 */
export function readDanfeText(text: string, now = Date.now()): ReadInvoice | null {
  const flat = text.replace(/\s+/g, " ");
  const chave = findChaves(flat)[0];
  if (!chave) return null;
  const parts = parseChaveAcesso(chave);

  const linha = findLinhaDigitavel(flat);
  let boletoAmount: number | null = null;
  let boletoDue: string | null = null;
  if (linha) {
    const boleto = parseLinhaDigitavel(linha, {
      referenceDate: toLocalDate(new Date(now)),
    });
    if (boleto.kind === "bancario") {
      boletoAmount = boleto.amount;
      boletoDue = boleto.dueDate;
    }
  }

  const total =
    amountAfter(flat, /VALOR TOTAL DA NOTA/i) ??
    amountAfter(flat, /V(?:ALOR|\.)\s*TOTAL/i) ??
    boletoAmount;
  if (total === null) return null;

  const due = dateAfter(flat, /VENC(?:IMENTO|\.)?/i) ?? boletoDue;
  const issued = dateAfter(flat, /DATA DA EMISS[ÃA]O|EMISS[ÃA]O/i);
  const supplier = SUPPLIERS.find((candidate) => candidate.cnpj === parts.emitterCnpj);
  const series = String(Number(parts.series));
  const number = String(Number(parts.number));

  return {
    reading: "danfe_text",
    chaveAcesso: chave,
    model: parts.model,
    series,
    number,
    issueDate: issued,
    issuer: { cnpj: parts.emitterCnpj, name: supplier?.name ?? null },
    recipientCnpj: null,
    totalCentavos: total,
    items: [],
    installments: due ? [{ number: "001", dueDate: due, amountCentavos: total }] : [],
    paymentMethods: linha ? ["15"] : [],
    linhaDigitavel: linha,
  };
}
