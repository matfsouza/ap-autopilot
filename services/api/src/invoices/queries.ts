import {
  approvals,
  auditEvents,
  checkResults,
  invoiceFields,
  invoiceItems,
  invoices,
  payments,
  purchaseOrders,
  users,
  type InvoiceStatus,
  type Tx,
} from "@ap/db";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { decodeCursor, encodeCursor, escapeLike } from "../pagination.js";
import type { InvoiceDetail, InvoiceSummary } from "./schemas.js";

const flags = sql<string[]>`coalesce(array(
  select distinct c.code from check_results c
  where c.invoice_id = "invoices"."id" and not c.passed order by c.code
), '{}')`;

const summaryColumns = {
  id: invoices.id,
  status: invoices.status,
  supplierName: invoices.supplierName,
  supplierCnpj: invoices.supplierCnpj,
  number: invoices.number,
  totalCentavos: invoices.totalCentavos,
  dueDate: invoices.dueDate,
  receivedAt: invoices.receivedAt,
  receivedAtText: sql<string>`${invoices.receivedAt}::text`,
  flags,
};

export interface ListFilter {
  status?: InvoiceStatus | undefined;
  q?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

export async function listInvoices(
  tx: Tx,
  filter: ListFilter,
): Promise<{ items: InvoiceSummary[]; nextCursor: string | null }> {
  const where: SQL[] = [];
  if (filter.status) where.push(eq(invoices.status, filter.status));
  if (filter.q) {
    const term = `%${escapeLike(filter.q)}%`;
    const digits = filter.q.replace(/\D/g, "");
    const matches = [ilike(invoices.supplierName, term), ilike(invoices.number, term)];
    if (digits.length >= 4) matches.push(ilike(invoices.supplierCnpj, `%${digits}%`));
    const any = or(...matches);
    if (any) where.push(any);
  }
  if (filter.cursor) {
    const c = decodeCursor(filter.cursor);
    where.push(
      sql`(${invoices.receivedAt}, ${invoices.id}) < (${c.at}::timestamptz, ${c.id}::uuid)`,
    );
  }
  const rows = await tx
    .select(summaryColumns)
    .from(invoices)
    .where(and(...where))
    .orderBy(desc(invoices.receivedAt), desc(invoices.id))
    .limit(filter.limit + 1);

  const page = rows.slice(0, filter.limit);
  const last = page.at(-1);
  return {
    items: page.map(toSummary),
    nextCursor:
      rows.length > filter.limit && last ? encodeCursor(last.receivedAtText, last.id) : null,
  };
}

export async function invoiceSummaries(
  tx: Tx,
  ids: readonly string[],
): Promise<Map<string, InvoiceSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select(summaryColumns)
    .from(invoices)
    .where(inArray(invoices.id, [...ids]));
  return new Map(rows.map((row) => [row.id, toSummary(row)]));
}

function toSummary(row: {
  id: string;
  status: InvoiceStatus;
  supplierName: string;
  supplierCnpj: string;
  number: string;
  totalCentavos: number;
  dueDate: string | null;
  receivedAt: Date;
  flags: string[];
}): InvoiceSummary {
  return {
    id: row.id,
    status: row.status,
    supplierName: row.supplierName,
    supplierCnpj: row.supplierCnpj,
    number: row.number,
    totalCentavos: row.totalCentavos,
    dueDate: row.dueDate,
    receivedAt: row.receivedAt.toISOString(),
    flags: row.flags,
  };
}

export async function getInvoiceDetail(tx: Tx, id: string): Promise<InvoiceDetail | null> {
  const [row] = await tx
    .select({
      ...summaryColumns,
      source: invoices.source,
      series: invoices.series,
      issueDate: invoices.issueDate,
      decision: invoices.decision,
      po: {
        id: purchaseOrders.id,
        number: purchaseOrders.number,
        totalCentavos: purchaseOrders.totalCentavos,
      },
    })
    .from(invoices)
    .leftJoin(purchaseOrders, eq(purchaseOrders.id, invoices.purchaseOrderId))
    .where(eq(invoices.id, id))
    .limit(1);
  if (!row) return null;

  const [fields, items, checks, approvalRows, paymentRows, timeline] = await Promise.all([
    tx
      .select()
      .from(invoiceFields)
      .where(eq(invoiceFields.invoiceId, id))
      .orderBy(asc(invoiceFields.name)),
    tx
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, id))
      .orderBy(asc(invoiceItems.line)),
    tx
      .select()
      .from(checkResults)
      .where(eq(checkResults.invoiceId, id))
      .orderBy(asc(checkResults.createdAt)),
    tx
      .select({
        by: users.name,
        role: users.role,
        action: approvals.action,
        at: approvals.createdAt,
        comment: approvals.comment,
      })
      .from(approvals)
      .innerJoin(users, eq(users.id, approvals.userId))
      .where(eq(approvals.invoiceId, id))
      .orderBy(asc(approvals.createdAt)),
    tx.select().from(payments).where(eq(payments.invoiceId, id)).limit(1),
    tx
      .select({ at: auditEvents.occurredAt, type: auditEvents.type, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.invoiceId, id))
      .orderBy(asc(auditEvents.seq)),
  ]);
  const payment = paymentRows[0];

  return {
    ...toSummary(row),
    source: row.source,
    series: row.series,
    issueDate: row.issueDate,
    decision: row.decision,
    purchaseOrder: row.po,
    fields: fields.map((f) => ({
      name: f.name,
      value: f.value,
      confidence: f.confidence,
      evidence: f.evidence,
      source: f.source,
    })),
    items: items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPriceCentavos: i.unitPriceCentavos,
      totalCentavos: i.totalCentavos,
    })),
    checks: checks.map((c) => ({
      code: c.code,
      passed: c.passed,
      severity: c.severity,
      reason: c.reason,
    })),
    approvals: approvalRows.map((a) => ({ ...a, at: a.at.toISOString() })),
    payment: payment
      ? {
          scheduledFor: payment.scheduledFor,
          status: payment.status,
          paidAt: payment.paidAt?.toISOString() ?? null,
          method: payment.method,
          provider: payment.provider,
          providerPaymentId: payment.providerPaymentId,
          attempt: payment.attempt,
          failedAt: payment.failedAt?.toISOString() ?? null,
          failureReason: payment.failureReason,
        }
      : null,
    timeline: timeline.map((t) => ({
      at: t.at.toISOString(),
      type: t.type,
      summary: typeof t.payload["summary"] === "string" ? t.payload["summary"] : t.type,
    })),
  };
}
