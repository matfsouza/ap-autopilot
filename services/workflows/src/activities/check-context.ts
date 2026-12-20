import {
  goodsReceiptItems,
  goodsReceipts,
  invoiceFields,
  invoiceItems,
  invoices,
  payments,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  type Tx,
} from "@ap/db";
import {
  centavos,
  localDate,
  quantity,
  QUANTITY_SCALE,
  threeWayMatch,
  verifyNfeSignature,
  type InvoiceCheckContext,
  type ThreeWayMatchResult,
} from "@ap/domain";
import { and, asc, eq, isNotNull, lte, ne, notInArray } from "drizzle-orm";
import { asString, FIELD, fieldValue } from "./extraction.js";

// Money and the CNPJ must be right; a wrong description costs nothing.
export const CONFIDENCE_THRESHOLDS: Record<string, number> = {
  [FIELD.total]: 0.95,
  [FIELD.supplierCnpj]: 0.95,
  [FIELD.linhaDigitavel]: 0.95,
  [FIELD.dueDate]: 0.85,
  [FIELD.number]: 0.85,
};
export const DEFAULT_THRESHOLD = 0.7;
const REQUIRED = new Set<string>([FIELD.total, FIELD.supplierCnpj, FIELD.number]);

const toQuantity = (decimal: number) => quantity(Math.round(decimal * QUANTITY_SCALE));

type Invoice = typeof invoices.$inferSelect;

async function matchFor(
  tx: Tx,
  invoice: Invoice,
  toleranceBp: number,
): Promise<ThreeWayMatchResult | null | undefined> {
  if (!invoice.supplierId) return undefined;
  const orders = await tx
    .select({ id: purchaseOrders.id, total: purchaseOrders.totalCentavos })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.supplierId, invoice.supplierId));
  if (orders.length === 0) return undefined;

  let poId = invoice.purchaseOrderId;
  if (!poId) {
    const taken = await tx
      .select({ id: invoices.purchaseOrderId })
      .from(invoices)
      .where(and(ne(invoices.id, invoice.id), isNotNull(invoices.purchaseOrderId)));
    const free = orders.filter((o) => !taken.some((t) => t.id === o.id));
    free.sort(
      (a, b) =>
        Math.abs(a.total - invoice.totalCentavos) - Math.abs(b.total - invoice.totalCentavos),
    );
    poId = free[0]?.id ?? null;
    if (!poId) return null;
    await tx.update(invoices).set({ purchaseOrderId: poId }).where(eq(invoices.id, invoice.id));
  }

  const [poLines, receiptLines, lines] = await Promise.all([
    tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, poId)),
    tx
      .select({ line: goodsReceiptItems.line, quantity: goodsReceiptItems.quantity })
      .from(goodsReceiptItems)
      .innerJoin(goodsReceipts, eq(goodsReceipts.id, goodsReceiptItems.goodsReceiptId))
      .where(eq(goodsReceipts.purchaseOrderId, poId)),
    tx
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoice.id))
      .orderBy(asc(invoiceItems.line)),
  ]);
  const codeOfLine = new Map(poLines.map((l) => [l.line, l.code]));
  return threeWayMatch({
    invoice: {
      lines: lines.map((l) => ({
        code: l.code,
        quantity: toQuantity(l.quantity),
        total: centavos(l.totalCentavos),
      })),
      total: centavos(invoice.totalCentavos),
    },
    po: {
      lines: poLines.map((l) => ({
        code: l.code,
        quantity: toQuantity(l.quantity),
        unitPrice: centavos(l.unitPriceCentavos),
      })),
    },
    receipt: {
      lines: receiptLines.map((r) => ({
        code: codeOfLine.get(r.line) ?? "",
        quantity: toQuantity(r.quantity),
      })),
    },
    toleranceBp,
  });
}

export async function buildCheckContext(
  tx: Tx,
  invoice: Invoice,
  document: Buffer | null,
  toleranceBp: number,
  now: Date,
): Promise<InvoiceCheckContext> {
  const fields = await tx
    .select()
    .from(invoiceFields)
    .where(eq(invoiceFields.invoiceId, invoice.id));

  const [duplicate] = invoice.businessKey
    ? await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(
          and(
            eq(invoices.businessKey, invoice.businessKey),
            ne(invoices.id, invoice.id),
            notInArray(invoices.status, ["rejected"]),
            lte(invoices.receivedAt, invoice.receivedAt),
          ),
        )
        .limit(1)
    : [];

  const supplier = invoice.supplierId
    ? (await tx.select().from(suppliers).where(eq(suppliers.id, invoice.supplierId)))[0]
    : undefined;
  const paidBefore = invoice.supplierId
    ? await tx
        .select({ id: payments.id })
        .from(payments)
        .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
        .where(and(eq(invoices.supplierId, invoice.supplierId), ne(invoices.id, invoice.id)))
        .limit(1)
    : [];

  const linha = asString(fieldValue(fields, FIELD.linhaDigitavel));
  const beneficiary = asString(fieldValue(fields, FIELD.beneficiaryCnpj));
  const pix = asString(fieldValue(fields, FIELD.pixKey));
  const xml = invoice.source === "nfe_xml" && document ? document.toString("utf8") : null;

  const match = await matchFor(tx, invoice, toleranceBp);
  return {
    now,
    invoice: {
      issuerCnpj: invoice.supplierCnpj,
      amount: centavos(invoice.totalCentavos),
      ...(invoice.dueDate ? { dueDate: localDate(invoice.dueDate) } : {}),
    },
    supplier: { cnpj: supplier?.cnpj ?? invoice.supplierCnpj, isNew: paidBefore.length === 0 },
    isDuplicate: duplicate !== undefined,
    ...(xml && invoice.chaveAcesso
      ? { nfe: { chaveAcesso: invoice.chaveAcesso, signature: verifyNfeSignature(xml) } }
      : {}),
    ...(match === undefined ? {} : { match }),
    ...(linha
      ? {
          boleto: {
            linhaDigitavel: linha,
            ...(beneficiary ? { beneficiaryCnpj: beneficiary } : {}),
          },
        }
      : {}),
    ...(pix ? { pix: { key: pix } } : {}),
    ...(invoice.source === "llm"
      ? {
          extraction: {
            fields: fields
              .filter((f) => f.source !== "human" && (f.value !== null || REQUIRED.has(f.name)))
              .map((f) => ({ name: f.name, confidence: f.confidence })),
            thresholds: CONFIDENCE_THRESHOLDS,
            defaultThreshold: DEFAULT_THRESHOLD,
          },
        }
      : {}),
  };
}
