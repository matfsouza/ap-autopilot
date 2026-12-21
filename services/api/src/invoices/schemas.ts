import { z } from "zod";

export const InvoiceStatusSchema = z
  .enum([
    "received",
    "extracted",
    "needs_review",
    "validated",
    "blocked",
    "auto_approved",
    "pending_approval",
    "approved",
    "rejected",
    "scheduled",
    "payment_failed",
    "paid",
    "reconciled",
  ])
  .meta({ id: "InvoiceStatus" });

const Centavos = z.number().int().nonnegative();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const InvoiceSummarySchema = z
  .object({
    id: z.uuid(),
    status: InvoiceStatusSchema,
    supplierName: z.string(),
    supplierCnpj: z.string(),
    number: z.string(),
    totalCentavos: Centavos,
    dueDate: IsoDate.nullable(),
    receivedAt: z.iso.datetime(),
    flags: z.array(z.string()),
  })
  .meta({ id: "InvoiceSummary" });

export const InvoiceDetailSchema = InvoiceSummarySchema.extend({
  source: z.enum(["nfe_xml", "llm"]),
  series: z.string().nullable(),
  issueDate: IsoDate.nullable(),
  fields: z.array(
    z.object({
      name: z.string(),
      value: z.unknown(),
      confidence: z.number().min(0).max(1),
      evidence: z.string().nullable(),
      source: z.enum(["xml", "llm", "human"]),
    }),
  ),
  items: z.array(
    z.object({
      description: z.string(),
      quantity: z.number().nonnegative(),
      unitPriceCentavos: Centavos,
      totalCentavos: Centavos,
    }),
  ),
  checks: z.array(
    z.object({
      code: z.string(),
      passed: z.boolean(),
      severity: z.enum(["info", "review", "block"]),
      reason: z.string(),
    }),
  ),
  decision: z.enum(["block", "needs_review", "auto_approve", "pending_approval"]).nullable(),
  purchaseOrder: z.object({ id: z.uuid(), number: z.string(), totalCentavos: Centavos }).nullable(),
  approvals: z.array(
    z.object({
      by: z.string(),
      role: z.enum(["analyst", "manager", "director"]),
      action: z.enum(["approve", "reject"]),
      at: z.iso.datetime(),
      comment: z.string().nullable(),
    }),
  ),
  payment: z
    .object({
      scheduledFor: IsoDate,
      status: z.enum(["scheduled", "processing", "paid", "failed"]),
      paidAt: z.iso.datetime().nullable(),
      method: z.enum(["boleto", "pix", "ted"]).nullable(),
      provider: z.string().nullable(),
      providerPaymentId: z.string().nullable(),
      attempt: z.number().int().positive(),
      failedAt: z.iso.datetime().nullable(),
      failureReason: z.string().nullable(),
    })
    .nullable(),
  timeline: z.array(z.object({ at: z.iso.datetime(), type: z.string(), summary: z.string() })),
}).meta({ id: "InvoiceDetail" });

export const InvoiceListQuerySchema = z.object({
  status: InvoiceStatusSchema.optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
});

export const InvoiceListSchema = z
  .object({ items: z.array(InvoiceSummarySchema), nextCursor: z.string().nullable() })
  .meta({ id: "InvoiceList" });

export const UploadAcceptedSchema = z
  .object({ id: z.uuid(), status: InvoiceStatusSchema })
  .meta({ id: "UploadAccepted" });

export const IdParamsSchema = z.object({ id: z.uuid() });

export type InvoiceSummary = z.infer<typeof InvoiceSummarySchema>;
export type InvoiceDetail = z.infer<typeof InvoiceDetailSchema>;
