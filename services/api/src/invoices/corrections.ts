import {
  appendAudit,
  fieldCorrections,
  invoiceFields,
  invoices,
  withTenant,
  type Database,
} from "@ap/db";
import { isValidCnpj, isValidLinhaDigitavel, type JsonValue } from "@ap/domain";
import { FIELD, invoiceColumnsFromFields } from "@ap/workflows";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { badRequest, conflict, notFound } from "../problem.js";
import type { InvoiceWorkflowGateway } from "../workflows/gateway.js";

const cnpj = z
  .string()
  .transform((v) => v.replace(/[.\-/\s]/g, "").toUpperCase())
  .refine(isValidCnpj, "CNPJ check digits are wrong");
const date = z.iso.date();
const text = z.string().trim().min(1).max(200);

const VALUE_SCHEMAS: Record<string, z.ZodType<JsonValue>> = {
  [FIELD.supplierCnpj]: cnpj,
  [FIELD.beneficiaryCnpj]: cnpj.nullable(),
  [FIELD.supplierName]: text,
  [FIELD.number]: z.string().trim().min(1).max(30),
  [FIELD.series]: z.string().trim().max(5).nullable(),
  [FIELD.issueDate]: date.nullable(),
  [FIELD.dueDate]: date.nullable(),
  [FIELD.total]: z.number().int().min(1).max(1e13),
  [FIELD.linhaDigitavel]: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine(isValidLinhaDigitavel, "Linha digitável check digits are wrong")
    .nullable(),
  [FIELD.pixKey]: z.string().trim().max(140).nullable(),
};

export const CorrectableField = z.enum(Object.values(FIELD) as [string, ...string[]]);

export const CorrectionBodySchema = z
  .object({ field: CorrectableField, value: z.union([z.string(), z.number(), z.null()]) })
  .meta({ id: "FieldCorrection" });

export const CorrectionResultSchema = z
  .object({ id: z.uuid(), field: z.string(), value: z.unknown(), status: z.string() })
  .meta({ id: "FieldCorrectionResult" });

export class CorrectionService {
  constructor(
    private readonly db: Database,
    private readonly workflows: InvoiceWorkflowGateway,
    private readonly now: () => Date,
  ) {}

  async correct(input: {
    tenantId: string;
    userId: string;
    invoiceId: string;
    field: string;
    value: unknown;
  }) {
    const schema = VALUE_SCHEMAS[input.field];
    if (!schema) throw badRequest(`${input.field} cannot be corrected`);
    const parsed = schema.safeParse(input.value);
    if (!parsed.success)
      throw badRequest(`${input.field}: ${parsed.error.issues[0]?.message ?? "invalid value"}`);
    const value = parsed.data;
    const now = this.now();

    const result = await withTenant(this.db, input.tenantId, async (tx) => {
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, input.invoiceId))
        .for("update");
      if (!invoice) throw notFound("Invoice");
      if (invoice.status !== "needs_review") {
        throw conflict(
          `Fields can only be corrected while the invoice is in review (it is ${invoice.status})`,
        );
      }
      const [previous] = await tx
        .select()
        .from(invoiceFields)
        .where(and(eq(invoiceFields.invoiceId, invoice.id), eq(invoiceFields.name, input.field)));

      await tx.insert(fieldCorrections).values({
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        field: input.field,
        previousValue: previous?.value ?? null,
        correctedValue: value,
        previousConfidence: previous?.confidence ?? null,
        correctedBy: input.userId,
        createdAt: now,
      });
      await tx
        .insert(invoiceFields)
        .values({
          tenantId: input.tenantId,
          invoiceId: invoice.id,
          name: input.field,
          value,
          confidence: 1,
          evidence: null,
          source: "human",
        })
        .onConflictDoUpdate({
          target: [invoiceFields.invoiceId, invoiceFields.name],
          set: { value, confidence: 1, evidence: null, source: "human" },
        });
      const fields = await tx
        .select()
        .from(invoiceFields)
        .where(eq(invoiceFields.invoiceId, invoice.id));
      await tx
        .update(invoices)
        .set({ ...invoiceColumnsFromFields(fields, invoice.chaveAcesso), updatedAt: now })
        .where(eq(invoices.id, invoice.id));
      await appendAudit(tx, {
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        type: "invoice.field_corrected",
        actor: `user:${input.userId}`,
        occurredAt: now,
        payload: { summary: `Corrected ${input.field.replaceAll("_", " ")}`, field: input.field },
      });
      return { workflowId: invoice.workflowId, status: invoice.status };
    });

    await this.workflows.correct(result.workflowId, { userId: input.userId });
    return { id: input.invoiceId, field: input.field, value, status: result.status };
  }
}
