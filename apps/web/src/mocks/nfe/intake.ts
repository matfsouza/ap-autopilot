import { isValidChaveAcesso, parseChaveAcesso } from "@ap/domain/chave-acesso";
import { runInvoiceChecks, type CheckCode, type CheckResult } from "@ap/domain/checks";
import { isValidCnpj, formatCnpj, normalizeCnpj } from "@ap/domain/cnpj";
import { decide } from "@ap/domain/decision";
import { normalizeDocumentNumber } from "@ap/domain/dedupe";
import { centavos } from "@ap/domain/money";
import type { LocalDate } from "@ap/domain/calendar";
import type { Check, ExtractedField, LineItem } from "@/api/types";
import { AUTO_APPROVAL_LIMIT, type MockInvoice } from "../data/seed";
import { SUPPLIERS } from "../data/suppliers";

/** Categories whose purchases go through a purchase order, same list as the seed. */
const PO_CATEGORIES = new Set(["Insumos", "Manutenção", "Qualidade", "RH", "Marketing"]);

/** NF-e pag/detPag/tPag, as the SEFAZ manual names them. */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  "01": "Dinheiro",
  "02": "Cheque",
  "03": "Cartão de crédito",
  "04": "Cartão de débito",
  "05": "Crédito loja",
  "10": "Vale alimentação",
  "11": "Vale refeição",
  "12": "Vale presente",
  "13": "Vale combustível",
  "15": "Boleto bancário",
  "16": "Depósito bancário",
  "17": "Pix",
  "18": "Transferência bancária",
  "19": "Programa de fidelidade",
  "90": "Sem pagamento",
  "99": "Outros",
};

/** What the demo knows about an uploaded document, whichever way it was read. */
export interface ReadInvoice {
  reading: "nfe_xml" | "danfe_text";
  chaveAcesso: string;
  model: string;
  series: string;
  number: string;
  issueDate: string | null;
  issuer: { cnpj: string; name: string | null };
  recipientCnpj: string | null;
  totalCentavos: number;
  items: LineItem[];
  installments: { number: string; dueDate: string; amountCentavos: number }[];
  paymentMethods: string[];
  linhaDigitavel: string | null;
}

export interface IntakeContext {
  id: string;
  fileName: string;
  uploadedBy: string;
  now: number;
  /** Everything already in the demo, to find duplicates and payment history. */
  invoices: readonly MockInvoice[];
}

const brDate = (value: string) => value.split("-").reverse().join("/");
const reais = (value: number) =>
  `R$ ${Math.trunc(value / 100).toLocaleString("pt-BR")},${String(value % 100).padStart(2, "0")}`;

/** "4821" → "000.004.821", the way a DANFE prints it. */
export function danfeNumber(number: string): string {
  const digits = number.replace(/\D/g, "");
  if (!digits || digits.length > 9) return number;
  return digits.padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");
}

function chaveCheck(read: ReadInvoice): Check {
  const code: CheckCode = "chave_acesso_invalid";
  if (!isValidChaveAcesso(read.chaveAcesso)) {
    return {
      code,
      passed: false,
      severity: "block",
      reason: "Dígito verificador da chave de acesso não confere (módulo 11)",
    };
  }
  const parts = parseChaveAcesso(read.chaveAcesso);
  const clashes = [
    parts.emitterCnpj !== normalizeCnpj(read.issuer.cnpj) && "CNPJ do emitente",
    parts.model !== read.model && "modelo",
    parts.series !== read.series.padStart(3, "0") && "série",
    parts.number !== read.number.replace(/\D/g, "").padStart(9, "0") && "número",
  ].filter(Boolean);
  return clashes.length
    ? {
        code,
        passed: false,
        severity: "block",
        reason: `A chave é válida, mas não bate com a nota: ${clashes.join(", ")}`,
      }
    : {
        code,
        passed: true,
        severity: "info",
        reason: "Dígito verificador confere e a chave bate com a nota",
      };
}

function findDuplicate(read: ReadInvoice, invoices: readonly MockInvoice[]) {
  const cnpj = normalizeCnpj(read.issuer.cnpj);
  const number = normalizeDocumentNumber(read.number);
  const series = normalizeDocumentNumber(read.series);
  for (const other of invoices) {
    if (other.status === "rejected") continue;
    if (other.chaveAcesso && other.chaveAcesso === read.chaveAcesso)
      return { other, why: "mesma chave de acesso" };
    if (
      other.supplierCnpj === cnpj &&
      normalizeDocumentNumber(other.number) === number &&
      normalizeDocumentNumber(other.series ?? "") === series
    )
      return { other, why: "mesmo emitente, número e série" };
  }
  return null;
}

/** The domain decides pass or fail; this only words the result for the screen. */
function inPortuguese(result: CheckResult, read: ReadInvoice, extra: Explain): string {
  const { passed } = result;
  switch (result.code) {
    case "cnpj_invalid":
      return passed
        ? "Dígitos verificadores do CNPJ conferem"
        : "Dígitos verificadores do CNPJ do emitente não conferem";
    case "duplicate":
      return passed
        ? "Nenhuma nota igual já recebida"
        : `Já recebida em ${extra.duplicate ?? "outra nota"}: pagar de novo seria pagar duas vezes`;
    case "po_missing":
      return passed
        ? "Pedido de compra encontrado"
        : `${extra.category ? `Compras de ${extra.category.toLowerCase()} exigem pedido` : "Fornecedor trabalha com pedido"}, e nenhum pedido em aberto cobre esta nota`;
    case "new_supplier":
      return passed
        ? `${extra.supplierName} já recebeu pagamentos antes`
        : extra.known
          ? `Primeira nota paga a ${extra.supplierName}`
          : `CNPJ ${isValidCnpj(read.issuer.cnpj) ? formatCnpj(read.issuer.cnpj) : read.issuer.cnpj} fora do cadastro de fornecedores: primeira nota deste emitente`;
    case "due_date_past":
      return passed
        ? "Vencimento é hoje ou depois"
        : `Vencimento ${brDate(extra.dueDate ?? "")} já passou`;
    case "boleto_invalid":
      return passed
        ? "Dígitos verificadores da linha digitável conferem"
        : "Linha digitável recusada: dígitos verificadores não conferem";
    case "boleto_amount_mismatch":
      return passed ? "Valor do boleto confere com a nota" : "Valor do boleto diverge da nota";
    default:
      return result.reason;
  }
}

interface Explain {
  dueDate: string | null;
  duplicate: string | null;
  category: string | null;
  supplierName: string;
  known: boolean;
}

/**
 * Builds the demo invoice for an uploaded document and runs the same checks and
 * decision the workflow runs. Facts the browser cannot know stay neutral, never a fake pass.
 */
export function invoiceFromRead(read: ReadInvoice, ctx: IntakeContext): MockInvoice {
  const cnpj = normalizeCnpj(read.issuer.cnpj);
  const supplier = SUPPLIERS.find((candidate) => candidate.cnpj === cnpj);
  const supplierName = read.issuer.name ?? supplier?.name ?? `Emitente ${cnpj}`;
  const paidBefore = ctx.invoices.some(
    (invoice) => invoice.supplierCnpj === cnpj && invoice.payment !== null,
  );
  const duplicate = findDuplicate(read, ctx.invoices);
  const usesPo = supplier ? PO_CATEGORIES.has(supplier.category) : false;
  const dueDate =
    [...read.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]?.dueDate ?? null;
  const amount = centavos(read.totalCentavos);

  const domainChecks = runInvoiceChecks({
    now: new Date(ctx.now),
    invoice: {
      issuerCnpj: cnpj,
      amount,
      ...(dueDate ? { dueDate: dueDate as LocalDate } : {}),
    },
    supplier: { cnpj, isNew: !paidBefore },
    isDuplicate: duplicate !== null,
    // A supplier who works with orders has none open for this upload; others have no orders.
    ...(usesPo ? { match: null } : {}),
    ...(read.linhaDigitavel ? { boleto: { linhaDigitavel: read.linhaDigitavel } } : {}),
  });
  const explain: Explain = {
    dueDate,
    duplicate: duplicate ? `NF ${duplicate.other.number} (${duplicate.why})` : null,
    category: supplier?.category ?? null,
    supplierName,
    known: supplier !== undefined,
  };
  const ruled: Check[] = [
    chaveCheck(read),
    ...domainChecks.map((result) => ({
      code: result.code,
      passed: result.passed,
      severity: result.severity,
      reason: inPortuguese(result, read, explain),
    })),
  ];
  const decision = decide(
    ruled.map((check) => ({ ...check, code: check.code as CheckCode })),
    amount,
    { autoApproveLimit: centavos(AUTO_APPROVAL_LIMIT) },
  );
  const checks: Check[] = [
    ...ruled,
    {
      code: "nfe_signature_invalid",
      passed: false,
      severity: "info",
      reason:
        read.reading === "nfe_xml"
          ? "Não conferida na demo: o servidor valida a assinatura com o certificado do emitente"
          : "Não conferida: o PDF não traz a assinatura, só o XML traz",
    },
  ];

  const evidence = (xmlPath: string, value: string) =>
    read.reading === "nfe_xml" ? `${xmlPath}: ${value}` : value;
  const source = read.reading === "nfe_xml" ? "xml" : "llm";
  const confidence = read.reading === "nfe_xml" ? 1 : 0.97;
  const field = (name: string, value: unknown, path: string, text: string): ExtractedField => ({
    name,
    value,
    confidence,
    evidence: evidence(path, text),
    source,
  });
  const method = read.paymentMethods
    .map((code) => PAYMENT_METHOD_LABEL[code] ?? `Código ${code}`)
    .join(", ");
  const fields: ExtractedField[] = [
    field("supplierName", supplierName, "emit/xNome", supplierName),
    field("supplierCnpj", cnpj, "emit/CNPJ", cnpj),
    field("number", danfeNumber(read.number), "ide/nNF", read.number),
    field("series", read.series, "ide/serie", read.series),
    ...(read.issueDate
      ? [field("issueDate", read.issueDate, "ide/dhEmi", brDate(read.issueDate))]
      : []),
    field("dueDate", dueDate, "cobr/dup/dVenc", dueDate ? brDate(dueDate) : "sem duplicata no XML"),
    field("totalCentavos", read.totalCentavos, "ICMSTot/vNF", reais(read.totalCentavos)),
    field("chaveAcesso", read.chaveAcesso, "infNFe/@Id", read.chaveAcesso),
    ...(read.recipientCnpj
      ? [field("recipientCnpj", read.recipientCnpj, "dest/CNPJ", read.recipientCnpj)]
      : []),
    ...(read.installments.length > 1
      ? [
          field(
            "installments",
            read.installments
              .map((dup) => `${brDate(dup.dueDate)} ${reais(dup.amountCentavos)}`)
              .join(" · "),
            "cobr/dup",
            `${read.installments.length} duplicatas`,
          ),
        ]
      : []),
    ...(method
      ? [field("paymentMethod", method, "pag/detPag/tPag", read.paymentMethods.join(", "))]
      : []),
    ...(read.linhaDigitavel
      ? [field("linhaDigitavel", read.linhaDigitavel, "boleto", read.linhaDigitavel)]
      : []),
  ];

  const preferred = read.linhaDigitavel
    ? "boleto"
    : read.paymentMethods.includes("17")
      ? "pix"
      : read.paymentMethods.some((code) => code === "16" || code === "18")
        ? "ted"
        : null;

  return {
    id: ctx.id,
    scenario: "uploaded",
    supplierId: supplier?.id ?? `sup_${cnpj}`,
    status: "validated",
    supplierName,
    supplierCnpj: cnpj,
    number: danfeNumber(read.number),
    totalCentavos: read.totalCentavos,
    dueDate,
    receivedAt: new Date(ctx.now).toISOString(),
    flags: checks.filter((check) => !check.passed && check.severity !== "info").map((c) => c.code),
    source: read.reading === "nfe_xml" ? "nfe_xml" : "llm",
    series: read.series,
    issueDate: read.issueDate,
    fields,
    items: read.items,
    checks,
    decision,
    purchaseOrder: null,
    approvals: [],
    payment: null,
    timeline: [],
    linhaDigitavel: read.linhaDigitavel ?? "",
    chaveAcesso: read.chaveAcesso,
    fileName: ctx.fileName,
    uploadedBy: ctx.uploadedBy,
    reading: read.reading,
    ...(preferred ? { preferredMethod: preferred } : {}),
  };
}

/** Lines of an NF-e as the dashboard shows them. */
export function lineItems(
  items: readonly { description: string; quantity: number; total: number }[],
  scale: number,
): LineItem[] {
  return items.map((item) => {
    const quantity = item.quantity / scale;
    return {
      description: item.description,
      quantity,
      unitPriceCentavos: quantity > 0 ? Math.round(item.total / quantity) : item.total,
      totalCentavos: item.total,
    };
  });
}
