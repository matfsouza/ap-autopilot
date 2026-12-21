import type { CheckCode } from "@ap/domain/check-result";
import type {
  Check,
  Decision,
  ExtractedField,
  InvoiceDetail,
  InvoiceStatus,
  LineItem,
  TimelineEntry,
} from "@/api/types";
import { ITEMS_BY_CATEGORY } from "./catalog";
import { createRandom, type Random } from "./random";
import { FRAUD_BENEFICIARY, SUPPLIERS, type Supplier } from "./suppliers";

export const AUTO_APPROVAL_LIMIT = 500_000;

export type Scenario =
  | "clean"
  | "high_value"
  | "duplicate"
  | "boleto_fraud"
  | "linha_invalid"
  | "over_po"
  | "low_confidence"
  | "new_supplier"
  | "bank_changed"
  /** Read from a file a visitor uploaded, checked by the domain rules. */
  | "uploaded";

export interface MockInvoice extends InvoiceDetail {
  scenario: Scenario;
  supplierId: string;
  linhaDigitavel: string;
  chaveAcesso: string | null;
  fileName: string;
  uploadedBy: string;
  /** How an uploaded file was read: for real in the browser, or simulated. */
  reading?: "nfe_xml" | "danfe_text" | "simulated";
  readingNote?: string;
  /** Payment method the document asks for (NF-e pag/tPag), when the demo can honour it. */
  preferredMethod?: Payment["method"];
}

/** Same rule as the fake payment provider: these attempts come back refused. */
export const FAILED_PAYMENT_REASON = "Conta de destino encerrada (falha simulada)";

export const METHOD_LABEL = { boleto: "boleto", pix: "Pix", ted: "TED" } as const;

type Payment = NonNullable<InvoiceDetail["payment"]>;

/** Stable, fake-looking provider reference, without touching the seeded random sequence. */
export function fakeProviderRef(seed: number, attempt = 1) {
  const a = (Math.imul(seed, 2654435761) >>> 0).toString(16).padStart(8, "0");
  const b = (Math.imul(seed + attempt * 7919, 40503) >>> 0).toString(16).padStart(8, "0");
  return `fake_${a}${b}`.slice(0, 25);
}

/** Same rule as the worker: a boleto is paid by its linha digitável, otherwise a transfer. */
export function paymentMethodFor(linhaDigitavel: string | null, seed: number): Payment["method"] {
  if (linhaDigitavel) return "boleto";
  return seed % 2 === 0 ? "pix" : "ted";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const iso = (ms: number) => new Date(ms).toISOString();
const isoDate = (ms: number) => iso(ms).slice(0, 10);
const brDate = (value: string) => value.split("-").reverse().join("/");
const reais = (centavos: number) =>
  `${Math.trunc(centavos / 100).toLocaleString("pt-BR")},${String(centavos % 100).padStart(2, "0")}`;

function buildItems(random: Random, supplier: Supplier): LineItem[] {
  const names = ITEMS_BY_CATEGORY[supplier.category] ?? ["Serviço prestado"];
  const target = random.int(supplier.ticket[0], supplier.ticket[1]);
  const count = random.int(1, Math.min(4, names.length));
  const items: LineItem[] = [];
  let remaining = target;
  for (let i = 0; i < count; i++) {
    const last = i === count - 1;
    const share = last ? remaining : Math.round(remaining * (0.3 + random.next() * 0.4));
    const quantity = random.pick([1, 1, 2, 4, 5, 10, 12, 20]);
    const unit = Math.max(100, Math.round(share / quantity));
    items.push({
      description: names[i % names.length] ?? "Item",
      quantity,
      unitPriceCentavos: unit,
      totalCentavos: unit * quantity,
    });
    remaining = Math.max(quantity * 100, remaining - unit * quantity);
  }
  return items;
}

function linha(random: Random): string {
  return `${random.digits(5)}.${random.digits(5)} ${random.digits(5)}.${random.digits(6)} ${random.digits(5)}.${random.digits(6)} ${random.digits(1)} ${random.digits(14)}`;
}

function buildChecks(scenario: Scenario, supplier: Supplier, po: string | null): Check[] {
  const pass = (code: CheckCode, reason: string): Check => ({
    code,
    passed: true,
    severity: "info",
    reason,
  });
  const fail = (code: CheckCode, severity: Check["severity"], reason: string): Check => ({
    code,
    passed: false,
    severity,
    reason,
  });

  return [
    pass("cnpj_invalid", "CNPJ com dígitos válidos e situação ativa na Receita"),
    scenario === "new_supplier"
      ? fail(
          "new_supplier",
          "review",
          `Primeira nota de ${supplier.name}; cadastro criado há 3 dias`,
        )
      : pass("new_supplier", "Fornecedor cadastrado há mais de 90 dias"),
    scenario === "duplicate"
      ? fail("duplicate", "block", "Mesmo número, CNPJ e valor já recebidos há 6 dias")
      : pass("duplicate", "Nenhuma nota igual nos últimos 90 dias"),
    ...(po === null
      ? [pass("po_missing", "Despesa recorrente sem pedido de compra (contrato vigente)")]
      : [
          pass("po_missing", `Pedido ${po} encontrado`),
          scenario === "over_po"
            ? fail(
                "amount_mismatch",
                "review",
                `Valor 4,2% acima do pedido ${po} (tolerância 0,5%)`,
              )
            : pass("amount_mismatch", `Valor confere com o pedido ${po}`),
          pass("quantity_mismatch", "Quantidades conferem com o recebimento"),
        ]),
    scenario === "boleto_fraud"
      ? fail(
          "boleto_beneficiary_mismatch",
          "block",
          `Beneficiário do boleto é ${FRAUD_BENEFICIARY.name}, não o fornecedor`,
        )
      : pass("boleto_beneficiary_mismatch", "Beneficiário do boleto é o próprio fornecedor"),
    scenario === "linha_invalid"
      ? fail(
          "boleto_invalid",
          "block",
          "Dígito verificador do 2º campo da linha digitável não confere",
        )
      : pass("boleto_invalid", "Dígitos verificadores da linha digitável conferem"),
    scenario === "bank_changed"
      ? fail("bank_details_changed", "review", "Conta bancária do fornecedor alterada há 2 dias")
      : pass("bank_details_changed", "Dados bancários iguais aos do cadastro"),
    scenario === "low_confidence"
      ? fail(
          "low_confidence_field",
          "review",
          "Vencimento lido com confiança 0,62; confirme no documento",
        )
      : pass("low_confidence_field", "Todos os campos com confiança acima de 0,90"),
  ];
}

export function decide(checks: Check[], totalCentavos: number): Decision {
  const failed = checks.filter((check) => !check.passed);
  if (failed.some((check) => check.severity === "block")) return "block";
  if (failed.some((check) => check.severity === "review")) return "needs_review";
  return totalCentavos > AUTO_APPROVAL_LIMIT ? "pending_approval" : "auto_approve";
}

function buildFields(
  random: Random,
  invoice: Omit<MockInvoice, "fields">,
  supplier: Supplier,
): ExtractedField[] {
  const fromXml = invoice.source === "nfe_xml";
  const confidence = (floor: number) =>
    fromXml ? 1 : Math.round((floor + random.next() * (0.99 - floor)) * 100) / 100;
  const source = fromXml ? "xml" : "llm";
  const due = invoice.dueDate ?? "";
  const lowDue = invoice.scenario === "low_confidence";
  return [
    {
      name: "supplierName",
      value: supplier.name,
      confidence: confidence(0.93),
      evidence: `EMITENTE ${supplier.name.toUpperCase()}`,
      source,
    },
    {
      name: "supplierCnpj",
      value: supplier.cnpj,
      confidence: confidence(0.95),
      evidence: `CNPJ ${supplier.cnpj}`,
      source,
    },
    {
      name: "number",
      value: invoice.number,
      confidence: confidence(0.94),
      evidence: `Nº ${invoice.number}`,
      source,
    },
    {
      name: "series",
      value: invoice.series,
      confidence: confidence(0.9),
      evidence: `SÉRIE ${invoice.series ?? ""}`,
      source,
    },
    {
      name: "issueDate",
      value: invoice.issueDate,
      confidence: confidence(0.92),
      evidence: `EMISSÃO ${brDate(invoice.issueDate ?? "")}`,
      source,
    },
    {
      name: "dueDate",
      value: due,
      confidence: lowDue ? 0.62 : confidence(0.9),
      evidence: `VENCIMENTO ${brDate(due)}`,
      source,
    },
    {
      name: "totalCentavos",
      value: invoice.totalCentavos,
      confidence: confidence(0.95),
      evidence: `VALOR TOTAL DA NOTA ${reais(invoice.totalCentavos)}`,
      source,
    },
    {
      name: "linhaDigitavel",
      value: invoice.linhaDigitavel,
      confidence: confidence(0.88),
      evidence: invoice.linhaDigitavel,
      source,
    },
    ...(invoice.purchaseOrder
      ? [
          {
            name: "purchaseOrder",
            value: invoice.purchaseOrder.number,
            confidence: confidence(0.9),
            evidence: `PEDIDO ${invoice.purchaseOrder.number}`,
            source,
          } satisfies ExtractedField,
        ]
      : []),
  ];
}

const STAGES: InvoiceStatus[] = [
  "received",
  "extracted",
  "validated",
  "pending_approval",
  "approved",
  "scheduled",
  "paid",
  "reconciled",
];

function timelineFor(invoice: MockInvoice, receivedMs: number): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let t = receivedMs;
  const push = (type: string, summary: string, gap: number) => {
    t += gap;
    entries.push({ at: iso(t), type, summary });
  };
  entries.push({
    at: iso(t),
    type: "received",
    summary: `Recebida por e-mail (${invoice.fileName})`,
  });
  if (invoice.status === "received") return entries;
  push(
    "extracted",
    invoice.source === "nfe_xml"
      ? "Campos lidos do XML da NF-e"
      : "Campos extraídos do PDF pelo modelo",
    invoice.source === "nfe_xml" ? 900 : 6_400,
  );
  if (invoice.status === "extracted") return entries;
  const failed = invoice.checks.filter((check) => !check.passed);
  push(
    "validated",
    failed.length
      ? `${invoice.checks.length} checagens, ${failed.length} com alerta`
      : `${invoice.checks.length} checagens sem alerta`,
    400,
  );
  if (invoice.status === "validated") return entries;
  const labels: Record<Decision, string> = {
    block: "Bloqueada: pagamento impedido até revisão",
    needs_review: "Enviada para revisão do analista",
    auto_approve: "Aprovada automaticamente pelas regras",
    pending_approval: "Enviada para aprovação por alçada",
  };
  if (invoice.decision) push("decision", labels[invoice.decision], 200);
  for (const approval of invoice.approvals) {
    t = Date.parse(approval.at);
    entries.push({
      at: approval.at,
      type: approval.action === "approve" ? "approved" : "rejected",
      summary: `${approval.action === "approve" ? "Aprovada" : "Rejeitada"} por ${approval.by}${approval.comment ? `: “${approval.comment}”` : ""}`,
    });
  }
  if (invoice.payment) {
    const payment = invoice.payment;
    push("scheduled", `Pagamento agendado para ${brDate(payment.scheduledFor)}`, 30 * MINUTE);
    const settledAt = payment.paidAt ?? payment.failedAt;
    const method = payment.method ? METHOD_LABEL[payment.method] : "Pix";
    if (settledAt) {
      const sentAt = Date.parse(settledAt) - 4 * MINUTE;
      entries.push({
        at: iso(sentAt),
        type: "submitted",
        summary: `Enviado ao banco por ${method}`,
      });
      entries.push({
        at: settledAt,
        type: payment.paidAt ? "paid" : "payment_failed",
        summary: payment.paidAt
          ? `Pago por ${method}, confirmado pelo banco`
          : `Pagamento recusado: ${payment.failureReason ?? "sem motivo informado"}`,
      });
      t = Date.parse(settledAt);
    }
  }
  if (invoice.status === "reconciled")
    push("reconciled", "Conciliada com o extrato bancário", 20 * HOUR);
  return entries;
}

interface BuildOptions {
  random: Random;
  supplier: Supplier;
  scenario: Scenario;
  status: InvoiceStatus;
  receivedMs: number;
  sequence: number;
  now: number;
}

export function buildInvoice({
  random,
  supplier,
  scenario,
  status,
  receivedMs,
  sequence,
  now,
}: BuildOptions): MockInvoice {
  const items = buildItems(random, supplier);
  const total = items.reduce((sum, item) => sum + item.totalCentavos, 0);
  const source = scenario === "low_confidence" || random.chance(0.25) ? "llm" : "nfe_xml";
  const issueMs = receivedMs - random.int(0, 2) * DAY;
  const termMs = issueMs + random.pick([10, 15, 21, 28, 30]) * DAY;
  // A failed payment was due already: that is why someone needs to act on it.
  const dueMs = status === "payment_failed" ? now - DAY : termMs;
  const hasPo = ["Insumos", "Manutenção", "Qualidade", "RH", "Marketing"].includes(
    supplier.category,
  );
  const poNumber = hasPo ? `PC-${2000 + random.int(100, 899)}` : null;
  const number = String(random.int(1_000, 999_999))
    .padStart(9, "0")
    .replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");
  const checks = buildChecks(scenario, supplier, poNumber);
  const decision = decide(checks, total);
  const stageIndex = STAGES.indexOf(status === "payment_failed" ? "scheduled" : status);
  const pastDecision = !["received", "extracted", "validated"].includes(status);

  const approvals: MockInvoice["approvals"] = [];
  if (status === "rejected") {
    approvals.push({
      by: "Bruno Tavares",
      role: "manager",
      action: "reject",
      at: iso(receivedMs + 3 * HOUR),
      comment: "Serviço não foi prestado neste mês",
    });
  } else if (
    ["approved", "scheduled", "payment_failed", "paid", "reconciled"].includes(status) &&
    decision !== "auto_approve"
  ) {
    const director = total > 5_000_000;
    approvals.push({
      by: director ? "Carla Menezes" : "Bruno Tavares",
      role: director ? "director" : "manager",
      action: "approve",
      at: iso(receivedMs + random.int(1, 5) * HOUR),
      comment: random.chance(0.3) ? "Conferido com o contrato" : null,
    });
  }

  const paid = stageIndex >= STAGES.indexOf("paid");
  const failed = status === "payment_failed";
  const scheduledFor = isoDate(Math.max(dueMs, receivedMs + DAY));
  const settledAt = iso(Math.min(now - HOUR, Date.parse(`${scheduledFor}T13:00:00Z`)));
  const sent = paid || failed;
  const payment: Payment | null =
    stageIndex >= STAGES.indexOf("scheduled")
      ? {
          scheduledFor,
          status: paid ? "paid" : failed ? "failed" : "scheduled",
          paidAt: paid ? settledAt : null,
          // Every seeded invoice carries a boleto, so the worker would pay it by its linha digitável.
          method: sent ? "boleto" : null,
          provider: sent ? "fake" : null,
          providerPaymentId: sent ? fakeProviderRef(sequence) : null,
          attempt: 1,
          failedAt: failed ? settledAt : null,
          failureReason: failed ? FAILED_PAYMENT_REASON : null,
        }
      : null;

  const id = `nf_${String(sequence).padStart(5, "0")}`;
  const base = {
    id,
    scenario,
    supplierId: supplier.id,
    status,
    supplierName: supplier.name,
    supplierCnpj: supplier.cnpj,
    number,
    totalCentavos: total,
    dueDate: isoDate(dueMs),
    receivedAt: iso(receivedMs),
    flags: checks.filter((check) => !check.passed).map((check) => check.code),
    source: source as MockInvoice["source"],
    series: "1",
    issueDate: isoDate(issueMs),
    items,
    checks: ["received", "extracted"].includes(status) ? [] : checks,
    decision: pastDecision ? decision : null,
    purchaseOrder: poNumber
      ? {
          id: `po_${poNumber}`,
          number: poNumber,
          totalCentavos: scenario === "over_po" ? Math.round(total / 1.042) : total,
        }
      : null,
    approvals,
    payment,
    timeline: [],
    linhaDigitavel: linha(random),
    chaveAcesso:
      source === "nfe_xml"
        ? `${random.digits(2)}${isoDate(issueMs).slice(2, 4)}${isoDate(issueMs).slice(5, 7)}${supplier.cnpj}55001${random.digits(19)}`
        : null,
    fileName:
      source === "nfe_xml"
        ? `NFe${random.digits(8)}.xml`
        : `boleto-${supplier.name.split(" ")[0]?.toLowerCase() ?? "nota"}-${number.replaceAll(".", "")}.pdf`,
    uploadedBy: "email",
  } satisfies Omit<MockInvoice, "fields">;
  const invoice: MockInvoice = {
    ...base,
    fields: status === "received" ? [] : buildFields(random, base, supplier),
  };
  invoice.timeline = timelineFor(invoice, receivedMs);
  return invoice;
}

const PLAN: { status: InvoiceStatus; scenario: Scenario; count: number }[] = [
  { status: "received", scenario: "clean", count: 1 },
  { status: "extracted", scenario: "clean", count: 1 },
  { status: "needs_review", scenario: "over_po", count: 3 },
  { status: "needs_review", scenario: "low_confidence", count: 3 },
  { status: "needs_review", scenario: "bank_changed", count: 2 },
  { status: "needs_review", scenario: "new_supplier", count: 2 },
  { status: "blocked", scenario: "duplicate", count: 3 },
  { status: "blocked", scenario: "boleto_fraud", count: 2 },
  { status: "blocked", scenario: "linha_invalid", count: 1 },
  { status: "pending_approval", scenario: "high_value", count: 11 },
  { status: "auto_approved", scenario: "clean", count: 7 },
  { status: "approved", scenario: "high_value", count: 5 },
  { status: "rejected", scenario: "high_value", count: 3 },
  { status: "scheduled", scenario: "clean", count: 14 },
  { status: "scheduled", scenario: "high_value", count: 9 },
  { status: "paid", scenario: "clean", count: 18 },
  { status: "paid", scenario: "high_value", count: 10 },
  { status: "reconciled", scenario: "clean", count: 26 },
  { status: "reconciled", scenario: "high_value", count: 12 },
  // Last, so adding them left every invoice above exactly as it was.
  { status: "payment_failed", scenario: "high_value", count: 1 },
  { status: "payment_failed", scenario: "clean", count: 1 },
];

const RECENCY: Partial<Record<InvoiceStatus, [number, number]>> = {
  received: [0, 0.05],
  extracted: [0, 0.05],
  needs_review: [0, 1.5],
  blocked: [0, 3],
  pending_approval: [0, 2],
  auto_approved: [0, 0.8],
  approved: [0.3, 1.5],
  rejected: [0.5, 4],
  scheduled: [0.5, 3],
  payment_failed: [4, 8],
  paid: [2, 5.5],
  reconciled: [3, 6.9],
};

export function seedInvoices(now: number, seed = 20261220): MockInvoice[] {
  const random = createRandom(seed);
  const invoices: MockInvoice[] = [];
  let sequence = 18_400;
  for (const { status, scenario, count } of PLAN) {
    for (let i = 0; i < count; i++) {
      const [from, to] = RECENCY[status] ?? [0, 6];
      const receivedMs = now - (from + random.next() * (to - from)) * DAY;
      const pool =
        scenario === "new_supplier"
          ? SUPPLIERS.filter((s) => s.newSupplier)
          : SUPPLIERS.filter((s) => !s.newSupplier);
      let supplier = random.pick(pool);
      if (scenario === "high_value") {
        const big = pool.filter((s) => s.ticket[1] > 1_500_000);
        supplier = random.pick(big);
      }
      if (scenario === "clean") {
        const small = pool.filter((s) => s.ticket[0] < 300_000);
        supplier = random.pick(small);
      }
      sequence += random.int(1, 7);
      const invoice = buildInvoice({
        random,
        supplier,
        scenario,
        status,
        receivedMs,
        sequence,
        now,
      });
      if (scenario === "clean" && invoice.totalCentavos > AUTO_APPROVAL_LIMIT) {
        const factor = AUTO_APPROVAL_LIMIT / invoice.totalCentavos;
        invoice.items = invoice.items.map((item) => {
          const unit = Math.max(100, Math.floor(item.unitPriceCentavos * factor * 0.9));
          return { ...item, unitPriceCentavos: unit, totalCentavos: unit * item.quantity };
        });
        invoice.totalCentavos = invoice.items.reduce((sum, item) => sum + item.totalCentavos, 0);
        invoice.fields = invoice.fields.map((field) =>
          field.name === "totalCentavos"
            ? {
                ...field,
                value: invoice.totalCentavos,
                evidence: `VALOR TOTAL DA NOTA ${reais(invoice.totalCentavos)}`,
              }
            : field,
        );
        if (invoice.decision === "pending_approval") invoice.decision = "auto_approve";
        invoice.approvals = [];
        invoice.timeline = timelineFor(invoice, Date.parse(invoice.receivedAt));
        if (invoice.purchaseOrder) invoice.purchaseOrder.totalCentavos = invoice.totalCentavos;
      }
      invoices.push(invoice);
    }
  }
  // Gaps between steps can run past "now" for recent invoices; nothing should be dated in the future.
  for (const invoice of invoices) {
    invoice.timeline = invoice.timeline.map((entry) =>
      Date.parse(entry.at) > now ? { ...entry, at: iso(now - MINUTE) } : entry,
    );
  }
  return invoices.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}
