import { z } from "zod";
import { InvoiceStatusSchema } from "../invoices/schemas.js";

export const DayMetricsSchema = z.object({
  date: z.iso.date(),
  received: z.number().int().nonnegative(),
  approved: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
});

export const MetricsSummarySchema = z
  .object({
    byStatus: z.partialRecord(InvoiceStatusSchema, z.number().int().nonnegative()),
    autoApprovalRate: z.number().min(0).max(1),
    medianProcessingSeconds: z.number().nonnegative(),
    fraudBlocked: z.number().int().nonnegative(),
    hoursSaved: z.number().nonnegative(),
    llmCostUsd: z.number().nonnegative(),
    last7Days: z.array(DayMetricsSchema),
  })
  .meta({ id: "MetricsSummary" });

export type MetricsSummary = z.infer<typeof MetricsSummarySchema>;
