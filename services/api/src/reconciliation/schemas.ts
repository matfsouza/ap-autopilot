import { z } from "zod";
import { InvoiceSummarySchema } from "../invoices/schemas.js";

export const StatementLineSchema = z
  .object({
    id: z.uuid(),
    date: z.iso.date(),
    description: z.string(),
    amountCentavos: z.number().int().nonnegative(),
  })
  .meta({ id: "StatementLine" });

export const ReconciliationResultSchema = z
  .object({
    statementId: z.uuid(),
    matched: z.array(
      z.object({
        line: StatementLineSchema,
        invoice: InvoiceSummarySchema,
        evidence: z.enum(["cnpj", "name", "amount_and_date"]),
      }),
    ),
    unmatched: z.array(StatementLineSchema),
    ambiguous: z.array(
      z.object({ line: StatementLineSchema, candidates: z.array(InvoiceSummarySchema) }),
    ),
    skipped: z
      .number()
      .int()
      .nonnegative()
      .describe("Transactions already imported from an earlier statement"),
  })
  .meta({ id: "ReconciliationResult" });

export const ReconciliationSchema = z
  .object({
    id: z.uuid(),
    uploadedAt: z.iso.datetime(),
    fileName: z.string(),
    matched: z.number().int().nonnegative(),
    unmatched: z.number().int().nonnegative(),
    ambiguous: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
  })
  .meta({ id: "Reconciliation" });

export type StatementLine = z.infer<typeof StatementLineSchema>;
export type ReconciliationResult = z.infer<typeof ReconciliationResultSchema>;
export type Reconciliation = z.infer<typeof ReconciliationSchema>;
