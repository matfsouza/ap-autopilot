import { parseLinhaDigitavel, BoletoError } from "./boleto.js";
import { daysBetween, toLocalDate, type LocalDate } from "./calendar.js";
import { isValidChaveAcesso } from "./chave-acesso.js";
import { failed, passed, type CheckResult } from "./check-result.js";
import { isValidCnpj, normalizeCnpj } from "./cnpj.js";
import { centavos, formatBRL, type Centavos } from "./money.js";
import type { ThreeWayMatchResult } from "./matching.js";
import type { NfeSignatureResult } from "./nfe-signature-result.js";
import { pixKeyBelongsTo } from "./pix.js";

export * from "./check-result.js";

export interface BankAccount {
  readonly bank: string;
  readonly agency: string;
  readonly account: string;
}

export interface ExtractedField {
  readonly name: string;
  readonly confidence: number;
}

export interface InvoiceCheckContext {
  readonly now: Date;
  readonly invoice: {
    readonly issuerCnpj: string;
    readonly amount: Centavos;
    readonly dueDate?: LocalDate;
  };
  readonly supplier: {
    readonly cnpj: string;
    readonly isNew: boolean;
    readonly lastPaidAccount?: BankAccount;
  };
  readonly isDuplicate: boolean;
  readonly nfe?: { readonly chaveAcesso: string; readonly signature: NfeSignatureResult };
  /** null when the company requires a PO and none was found. Omit when POs are not used. */
  readonly match?: ThreeWayMatchResult | null;
  readonly boleto?: { readonly linhaDigitavel: string; readonly beneficiaryCnpj?: string };
  readonly pix?: { readonly key: string; readonly dictOwnerDocument?: string };
  readonly payeeAccount?: BankAccount;
  /** Fields read by the LLM. NF-e XML never has these. */
  readonly extraction?: {
    readonly fields: readonly ExtractedField[];
    readonly thresholds: Readonly<Record<string, number>>;
    readonly defaultThreshold: number;
  };
}

function nfeChecks(nfe: NonNullable<InvoiceCheckContext["nfe"]>): CheckResult[] {
  return [
    isValidChaveAcesso(nfe.chaveAcesso)
      ? passed("chave_acesso_invalid", "Chave de acesso check digit is correct")
      : failed("chave_acesso_invalid", "block", "Chave de acesso check digit is wrong"),
    nfe.signature.valid
      ? passed("nfe_signature_invalid", "NF-e signature is valid")
      : failed("nfe_signature_invalid", "block", `NF-e signature failed: ${nfe.signature.reason}`),
  ];
}

function matchChecks(match: ThreeWayMatchResult | null | undefined): CheckResult[] {
  if (match === undefined) return [];
  if (match === null)
    return [failed("po_missing", "review", "No purchase order found for this invoice")];
  const quantityIssue = match.lines.find(
    (l) => l.status.startsWith("quantity_") || l.status === "not_ordered",
  );
  const priceIssue = match.lines.find((l) => l.status === "price_mismatch");
  return [
    passed("po_missing", "Purchase order found"),
    quantityIssue
      ? failed(
          "quantity_mismatch",
          "review",
          `Item ${quantityIssue.code}: ${quantityIssue.status.replace(/_/g, " ")}`,
        )
      : passed("quantity_mismatch", "Quantities agree with order and receipt"),
    priceIssue || !match.totalWithinTolerance
      ? failed(
          "amount_mismatch",
          "review",
          `Invoice differs from the order by ${formatBRL(centavos(Math.abs(match.difference)))}`,
        )
      : passed("amount_mismatch", "Amounts agree with the order"),
  ];
}

function boletoChecks(ctx: InvoiceCheckContext): CheckResult[] {
  if (!ctx.boleto) return [];
  let boleto;
  try {
    boleto = parseLinhaDigitavel(ctx.boleto.linhaDigitavel, {
      referenceDate: toLocalDate(ctx.now),
    });
  } catch (error) {
    if (!(error instanceof BoletoError)) throw error;
    return [failed("boleto_invalid", "block", `Linha digitável rejected: ${error.message}`)];
  }
  const results = [passed("boleto_invalid", "Linha digitável check digits are correct")];
  const beneficiary = ctx.boleto.beneficiaryCnpj;
  if (beneficiary !== undefined) {
    results.push(
      sameCompany(beneficiary, ctx.supplier.cnpj)
        ? passed("boleto_beneficiary_mismatch", "Boleto beneficiary is the supplier")
        : failed("boleto_beneficiary_mismatch", "block", "Boleto beneficiary is not the supplier"),
    );
  }
  if (boleto.amount !== null) {
    results.push(
      boleto.amount === ctx.invoice.amount
        ? passed("boleto_amount_mismatch", "Boleto amount matches the invoice")
        : failed(
            "boleto_amount_mismatch",
            "review",
            `Boleto is ${formatBRL(boleto.amount)}, invoice is ${formatBRL(ctx.invoice.amount)}`,
          ),
    );
  }
  return results;
}

function sameCompany(a: string, b: string): boolean {
  return (
    isValidCnpj(a) &&
    isValidCnpj(b) &&
    normalizeCnpj(a).slice(0, 8) === normalizeCnpj(b).slice(0, 8)
  );
}

function pixChecks(ctx: InvoiceCheckContext): CheckResult[] {
  if (!ctx.pix) return [];
  const ownership = pixKeyBelongsTo(ctx.pix.key, ctx.supplier.cnpj, ctx.pix.dictOwnerDocument);
  if (ownership === "owned")
    return [passed("pix_key_not_owned", "Pix key belongs to the supplier")];
  if (ownership === "not_owned") {
    return [
      failed("pix_key_not_owned", "block", "Pix key belongs to someone other than the supplier"),
    ];
  }
  return [failed("pix_key_not_owned", "review", "Pix key owner could not be confirmed")];
}

function bankChecks(ctx: InvoiceCheckContext): CheckResult[] {
  const last = ctx.supplier.lastPaidAccount;
  const payee = ctx.payeeAccount;
  if (!last || !payee) return [];
  const same = (["bank", "agency", "account"] as const).every(
    (key) =>
      last[key].replace(/\D/g, "").replace(/^0+/, "") ===
      payee[key].replace(/\D/g, "").replace(/^0+/, ""),
  );
  return [
    same
      ? passed("bank_details_changed", "Same bank account as the last payment")
      : failed(
          "bank_details_changed",
          "review",
          "Bank account differs from the last payment to this supplier",
        ),
  ];
}

function extractionChecks(extraction: InvoiceCheckContext["extraction"]): CheckResult[] {
  if (!extraction) return [];
  const low = extraction.fields.filter(
    (field) =>
      !(field.confidence >= (extraction.thresholds[field.name] ?? extraction.defaultThreshold)),
  );
  return [
    low.length === 0
      ? passed("low_confidence_field", "Every extracted field is above its threshold")
      : failed(
          "low_confidence_field",
          "review",
          `Low confidence: ${low.map((f) => f.name).join(", ")}`,
        ),
  ];
}

export function runInvoiceChecks(ctx: InvoiceCheckContext): CheckResult[] {
  const today = toLocalDate(ctx.now);
  const dueDate = ctx.invoice.dueDate;
  return [
    ...(ctx.nfe ? nfeChecks(ctx.nfe) : []),
    isValidCnpj(ctx.invoice.issuerCnpj)
      ? passed("cnpj_invalid", "Issuer CNPJ check digits are correct")
      : failed("cnpj_invalid", "review", "Issuer CNPJ check digits are wrong"),
    ctx.isDuplicate
      ? failed("duplicate", "block", "An invoice with the same dedupe key already exists")
      : passed("duplicate", "No other invoice with the same dedupe key"),
    ...matchChecks(ctx.match),
    ...boletoChecks(ctx),
    ...pixChecks(ctx),
    ...bankChecks(ctx),
    ctx.supplier.isNew
      ? failed("new_supplier", "review", "First invoice from this supplier")
      : passed("new_supplier", "Supplier has been paid before"),
    ...extractionChecks(ctx.extraction),
    ...(dueDate === undefined
      ? []
      : [
          daysBetween(today, dueDate) < 0
            ? failed("due_date_past", "review", `Due date ${dueDate} has already passed`)
            : passed("due_date_past", "Due date is today or later"),
        ]),
  ];
}
