import type {
  InvoiceDetail,
  InvoiceStatus,
  InvoiceSummary,
  InvoiceUpdatedEvent,
  Me,
  MetricsSummary,
  Reconciliation,
} from "@/api/types";
import { AuditChain } from "./audit-chain";
import { createRandom } from "./data/random";
import {
  AUTO_APPROVAL_LIMIT,
  decide,
  buildInvoice,
  FAILED_PAYMENT_REASON,
  fakeProviderRef,
  METHOD_LABEL,
  paymentMethodFor,
  seedInvoices,
  type MockInvoice,
  type Scenario,
} from "./data/seed";
import { SUPPLIERS } from "./data/suppliers";

type Listener = (event: InvoiceUpdatedEvent) => void;

const DAY = 86_400_000;
const random = createRandom(Date.now() >>> 0);

export function toSummary(invoice: MockInvoice): InvoiceSummary {
  const {
    id,
    status,
    supplierName,
    supplierCnpj,
    number,
    totalCentavos,
    dueDate,
    receivedAt,
    flags,
  } = invoice;
  return {
    id,
    status,
    supplierName,
    supplierCnpj,
    number,
    totalCentavos,
    dueDate,
    receivedAt,
    flags,
  };
}

export function toDetail(invoice: MockInvoice): InvoiceDetail {
  const detail: Partial<MockInvoice> = { ...invoice };
  delete detail.scenario;
  delete detail.supplierId;
  delete detail.uploadedBy;
  delete detail.reading;
  delete detail.preferredMethod;
  delete detail.readingNote;
  return detail as InvoiceDetail;
}

const DECISION_STATUS = {
  block: "blocked",
  needs_review: "needs_review",
  auto_approve: "auto_approved",
  pending_approval: "pending_approval",
} as const satisfies Record<string, InvoiceStatus>;

function extractedSummary(invoice: MockInvoice): string {
  switch (invoice.reading) {
    case "nfe_xml":
      return `Campos lidos do XML ${invoice.fileName}: ${invoice.items.length} ${invoice.items.length === 1 ? "item" : "itens"}, total e vencimento`;
    case "danfe_text":
      return `Chave de acesso e valores lidos do texto do PDF ${invoice.fileName}`;
    case "simulated":
      return `Leitura simulada na demo${invoice.readingNote ? ` (${invoice.readingNote})` : ""}: no sistema completo, uma IA paga lê ${invoice.fileName}`;
    default:
      return invoice.source === "nfe_xml"
        ? "Campos lidos do XML da NF-e"
        : "Campos extraídos do PDF pelo modelo";
  }
}

class DemoDatabase {
  invoices: MockInvoice[] = [];
  /** Fully built versions of invoices still moving through the pipeline. */
  private planned = new Map<string, MockInvoice>();
  readonly audit = new AuditChain();
  readonly reconciliations: Reconciliation[] = [];
  private listeners = new Set<Listener>();
  private sequence = 19_000;

  async init(now = Date.now()) {
    this.invoices = seedInvoices(now);
    const entries = this.invoices
      .flatMap((invoice) =>
        invoice.timeline.map((entry) => ({
          at: entry.at,
          actor:
            entry.type === "approved" || entry.type === "rejected"
              ? (invoice.approvals[0]?.by ?? "sistema")
              : "sistema",
          type: `invoice.${entry.type}`,
          summary: `NF ${invoice.number} · ${entry.summary}`,
          invoiceId: invoice.id,
        })),
      )
      .sort((a, b) => a.at.localeCompare(b.at));
    await Promise.all(entries.map((entry) => this.audit.append(entry)));
    this.reconciliations.push({
      id: "rec_001",
      uploadedAt: new Date(now - 2 * DAY).toISOString(),
      fileName: "extrato-itau-dezembro-1.ofx",
      matched: 38,
      unmatched: 2,
      ambiguous: 1,
    });
  }

  find(id: string) {
    return this.invoices.find((invoice) => invoice.id === id);
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private record(invoice: MockInvoice, type: string, summary: string, actor = "sistema") {
    const at = new Date().toISOString();
    invoice.timeline.push({ at, type, summary });
    void this.audit.append({
      at,
      actor,
      type: `invoice.${type}`,
      summary: `NF ${invoice.number} · ${summary}`,
      invoiceId: invoice.id,
    });
  }

  setStatus(invoice: MockInvoice, status: InvoiceStatus) {
    invoice.status = status;
    const event = { id: invoice.id, status, at: new Date().toISOString() };
    this.listeners.forEach((listener) => listener(event));
  }

  receive(
    options: {
      scenario?: Scenario;
      fileName?: string;
      uploadedBy?: string;
      /** Why a visitor's file could not be read for real. */
      readingNote?: string;
    } = {},
  ): MockInvoice {
    const scenario =
      options.scenario ??
      random.pick<Scenario>([
        "clean",
        "clean",
        "clean",
        "high_value",
        "high_value",
        "over_po",
        "low_confidence",
        "duplicate",
        "boleto_fraud",
      ]);
    const pool = SUPPLIERS.filter((supplier) =>
      scenario === "clean"
        ? supplier.ticket[0] < 300_000
        : scenario === "high_value"
          ? supplier.ticket[1] > 1_500_000
          : true,
    );
    this.sequence += random.int(1, 4);
    const now = Date.now();
    const full = buildInvoice({
      random,
      supplier: random.pick(pool),
      scenario,
      status: "validated",
      receivedMs: now,
      sequence: this.sequence,
      now,
    });
    if (scenario === "clean" && full.totalCentavos > AUTO_APPROVAL_LIMIT)
      return this.receive(options);
    full.decision = decide(full.checks, full.totalCentavos);
    if (options.fileName) {
      full.fileName = options.fileName;
      // A visitor's PDF or photo would go to the paid AI model; the demo makes the fields up.
      full.reading = "simulated";
      if (options.readingNote) full.readingNote = options.readingNote;
      full.source = "llm";
      full.chaveAcesso = null;
      full.fields = full.fields.map((field, index) => ({
        ...field,
        source: "llm" as const,
        confidence:
          field.source === "xml"
            ? Math.round((0.9 + ((index * 7) % 10) / 100) * 100) / 100
            : field.confidence,
      }));
    }
    return this.enqueue(full, options.uploadedBy);
  }

  /** A fresh invoice id, in the same sequence the simulator uses. */
  nextId() {
    this.sequence += random.int(1, 4);
    return `nf_${String(this.sequence).padStart(5, "0")}`;
  }

  /**
   * Takes a fully built invoice (checks and decision already known) and lets it walk the
   * pipeline step by step, the way the workflow would.
   */
  enqueue(full: MockInvoice, uploadedBy?: string): MockInvoice {
    full.uploadedBy = uploadedBy ?? "email";
    const invoice: MockInvoice = {
      ...full,
      status: "received",
      fields: [],
      checks: [],
      flags: [],
      decision: null,
      timeline: [],
      items: [],
    };
    this.planned.set(invoice.id, full);
    this.invoices.unshift(invoice);
    this.record(
      invoice,
      "received",
      uploadedBy
        ? `Enviada por ${uploadedBy} (${invoice.fileName})`
        : `Recebida por e-mail (${invoice.fileName})`,
    );
    this.setStatus(invoice, "received");
    return invoice;
  }

  /** Moves an in-flight invoice one step, the way the Temporal workflow would. */
  step(invoice: MockInvoice): boolean {
    const plan = this.planned.get(invoice.id);
    switch (invoice.status) {
      case "received":
        if (!plan) return false;
        invoice.fields = plan.fields;
        invoice.items = plan.items;
        this.record(invoice, "extracted", extractedSummary(invoice));
        this.setStatus(invoice, "extracted");
        return true;
      case "extracted": {
        if (!plan) return false;
        invoice.checks = plan.checks;
        invoice.flags = plan.flags;
        const alerts = plan.flags.length;
        // Same count as the checks panel: a check that does not apply is left out.
        const applicable = plan.checks.filter(
          (check) => check.passed || check.severity !== "info",
        ).length;
        this.record(
          invoice,
          "validated",
          alerts
            ? `${applicable} checagens, ${alerts} com alerta`
            : `${applicable} checagens sem alerta`,
        );
        this.setStatus(invoice, "validated");
        return true;
      }
      case "validated": {
        if (!plan?.decision) return false;
        invoice.decision = plan.decision;
        this.planned.delete(invoice.id);
        const labels = {
          block: "Bloqueada: pagamento impedido até revisão",
          needs_review: "Enviada para revisão do analista",
          auto_approve: "Aprovada automaticamente pelas regras",
          pending_approval: "Enviada para aprovação por alçada",
        };
        this.record(invoice, "decision", labels[plan.decision]);
        this.setStatus(invoice, DECISION_STATUS[plan.decision]);
        return true;
      }
      case "auto_approved":
      case "approved": {
        // No due date (an NF-e without duplicatas) means pay on the next run, like the worker.
        const due = invoice.dueDate ? Date.parse(`${invoice.dueDate}T12:00:00Z`) : Date.now();
        const scheduledFor = new Date(Math.max(Date.now(), due)).toISOString().slice(0, 10);
        invoice.payment = {
          scheduledFor,
          status: "scheduled",
          paidAt: null,
          method: null,
          provider: null,
          providerPaymentId: null,
          attempt: 1,
          failedAt: null,
          failureReason: null,
        };
        this.record(
          invoice,
          "scheduled",
          `Pagamento agendado para ${scheduledFor.split("-").reverse().join("/")}`,
        );
        this.setStatus(invoice, "scheduled");
        return true;
      }
      case "scheduled":
        return this.advancePayment(invoice);
      case "paid":
        this.record(invoice, "reconciled", "Conciliada com o extrato bancário");
        this.setStatus(invoice, "reconciled");
        return true;
      default:
        return false;
    }
  }

  /**
   * Mirrors the fake provider: the payment is sent, then the bank answers on a later tick.
   * A first attempt on an amount ending in 13 centavos is refused, like the backend's fake
   * provider; a resent one goes through, as if the supplier had fixed the account.
   */
  private advancePayment(invoice: MockInvoice): boolean {
    const payment = invoice.payment;
    if (!payment) return false;
    const seed = Number(invoice.id.replace(/\D/g, "")) || 1;
    if (payment.status === "scheduled") {
      const method = invoice.preferredMethod ?? paymentMethodFor(invoice.linhaDigitavel, seed);
      invoice.payment = {
        ...payment,
        status: "processing",
        method,
        provider: "fake",
        providerPaymentId: fakeProviderRef(seed, payment.attempt),
      };
      this.record(
        invoice,
        "submitted",
        `Enviado ao banco por ${METHOD_LABEL[method ?? "pix"]}${invoice.scenario === "uploaded" || invoice.reading ? " (na demo o relógio corre: sai sem esperar o vencimento)" : ""}`,
      );
      this.setStatus(invoice, "scheduled");
      return true;
    }
    if (payment.status !== "processing") return false;
    const method = METHOD_LABEL[payment.method ?? "pix"];
    const at = new Date().toISOString();
    if (invoice.totalCentavos % 100 === 13 && payment.attempt === 1) {
      invoice.payment = {
        ...payment,
        status: "failed",
        failedAt: at,
        failureReason: FAILED_PAYMENT_REASON,
      };
      this.record(invoice, "payment_failed", `Pagamento recusado: ${FAILED_PAYMENT_REASON}`);
      this.setStatus(invoice, "payment_failed");
      return true;
    }
    invoice.payment = { ...payment, status: "paid", paidAt: at };
    this.record(invoice, "paid", `Pago por ${method}, confirmado pelo banco`);
    this.setStatus(invoice, "paid");
    return true;
  }

  retryPayment(invoice: MockInvoice, me: Me) {
    if (!invoice.payment) return;
    invoice.payment = {
      ...invoice.payment,
      status: "scheduled",
      attempt: invoice.payment.attempt + 1,
      method: null,
      provider: null,
      providerPaymentId: null,
      failedAt: null,
      failureReason: null,
    };
    this.record(invoice, "scheduled", `${me.name} mandou o pagamento de novo`, me.name);
    this.setStatus(invoice, "scheduled");
  }

  /** Invoices a visitor sent that are ready to pay: they move every tick, so the demo shows it. */
  uploadsToPay() {
    return this.invoices.filter(
      (invoice) =>
        invoice.uploadedBy !== "email" &&
        !this.planned.has(invoice.id) &&
        ["auto_approved", "approved", "scheduled"].includes(invoice.status),
    );
  }

  inFlight() {
    return this.invoices.filter((invoice) => this.planned.has(invoice.id));
  }

  approve(invoice: MockInvoice, me: Me, comment: string | null) {
    invoice.approvals.push({
      by: me.name,
      role: me.role,
      action: "approve",
      at: new Date().toISOString(),
      comment,
    });
    this.record(
      invoice,
      "approved",
      `Aprovada por ${me.name}${comment ? `: “${comment}”` : ""}`,
      me.name,
    );
    this.setStatus(invoice, "approved");
  }

  reject(invoice: MockInvoice, me: Me, reason: string) {
    invoice.approvals.push({
      by: me.name,
      role: me.role,
      action: "reject",
      at: new Date().toISOString(),
      comment: reason,
    });
    this.record(invoice, "rejected", `Rejeitada por ${me.name}: “${reason}”`, me.name);
    this.setStatus(invoice, "rejected");
  }

  correct(invoice: MockInvoice, me: Me, name: string, value: unknown) {
    invoice.fields = invoice.fields.map((field) =>
      field.name === name ? { ...field, value, confidence: 1, source: "human" as const } : field,
    );
    if (name === "dueDate" && typeof value === "string") invoice.dueDate = value;
    this.record(invoice, "corrected", `${me.name} corrigiu o campo ${name}`, me.name);
    if (invoice.flags.includes("low_confidence_field") && name === "dueDate") {
      invoice.checks = invoice.checks.map((check) =>
        check.code === "low_confidence_field"
          ? { ...check, passed: true, reason: "Vencimento confirmado por pessoa" }
          : check,
      );
      invoice.flags = invoice.flags.filter((flag) => flag !== "low_confidence_field");
      if (invoice.status === "needs_review" && invoice.flags.length === 0) {
        const next =
          invoice.totalCentavos > AUTO_APPROVAL_LIMIT ? "pending_approval" : "auto_approved";
        invoice.decision = next === "pending_approval" ? "pending_approval" : "auto_approve";
        this.record(
          invoice,
          "decision",
          next === "pending_approval"
            ? "Revisada e enviada para aprovação"
            : "Revisada e aprovada automaticamente",
        );
        this.setStatus(invoice, next);
        return;
      }
    }
    this.setStatus(invoice, invoice.status);
  }

  metrics(now = Date.now()): MetricsSummary {
    const byStatus: MetricsSummary["byStatus"] = {};
    for (const invoice of this.invoices)
      byStatus[invoice.status] = (byStatus[invoice.status] ?? 0) + 1;
    const recent = this.invoices.filter(
      (invoice) => now - Date.parse(invoice.receivedAt) < 7 * DAY,
    );
    const decided = recent.filter((invoice) => invoice.decision);
    const auto = decided.filter((invoice) => invoice.decision === "auto_approve").length;
    const last7Days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now - (6 - index) * DAY).toISOString().slice(0, 10);
      const day = this.invoices.filter((invoice) => invoice.receivedAt.startsWith(date));
      return {
        date,
        received: day.length,
        approved: day.filter(
          (invoice) =>
            invoice.decision === "auto_approve" ||
            invoice.approvals.some((a) => a.action === "approve"),
        ).length,
        blocked: day.filter((invoice) => invoice.decision === "block").length,
      };
    });
    return {
      byStatus,
      autoApprovalRate: decided.length ? auto / decided.length : 0,
      medianProcessingSeconds: 7.4,
      fraudBlocked: recent.filter((invoice) => invoice.decision === "block").length,
      hoursSaved: Math.round((decided.length * 11) / 6) / 10,
      llmCostUsd:
        Math.round(recent.filter((invoice) => invoice.source === "llm").length * 0.0041 * 10_000) /
        10_000,
      last7Days,
    };
  }
}

export const db = new DemoDatabase();
