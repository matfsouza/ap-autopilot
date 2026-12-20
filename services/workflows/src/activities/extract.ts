import {
  advanceInvoice,
  invoiceFields,
  invoiceItems,
  invoices,
  suppliers,
  withTenant,
  type Tx,
} from "@ap/db";
import { centavos, invoiceDedupeKey, isValidCnpj, normalizeCnpj, parseNfeXml } from "@ap/domain";
import { ApplicationFailure } from "@temporalio/activity";
import { and, eq } from "drizzle-orm";
import type { InvoiceLifecycleInput } from "../shared.js";
import { SYSTEM_ACTOR, type ActivityDeps } from "./context.js";
import {
  asInteger,
  asString,
  extractionFromNfe,
  FIELD,
  fieldValue,
  type Extraction,
} from "./extraction.js";
import type { ExtractResult } from "./types.js";

const isoDate = (v: unknown) => {
  const s = asString(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

function businessKey(fields: Extraction["fields"], chave: string | null): string | null {
  if (chave) return invoiceDedupeKey({ kind: "nfe", chaveAcesso: chave });
  const cnpj = asString(fieldValue(fields, FIELD.supplierCnpj));
  const number = asString(fieldValue(fields, FIELD.number));
  const total = asInteger(fieldValue(fields, FIELD.total));
  if (!cnpj || !number || total === null || !isValidCnpj(cnpj)) return null;
  const series = asString(fieldValue(fields, FIELD.series));
  try {
    return invoiceDedupeKey({
      kind: "other",
      supplierCnpj: cnpj,
      number,
      ...(series ? { series } : {}),
      amount: centavos(total),
    });
  } catch {
    return null;
  }
}

async function supplierFor(tx: Tx, tenantId: string, cnpj: string | null, name: string | null) {
  if (!cnpj || !isValidCnpj(cnpj)) return null;
  const normalized = normalizeCnpj(cnpj);
  const [existing] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.cnpj, normalized)));
  if (existing) return existing.id;
  const [created] = await tx
    .insert(suppliers)
    .values({ tenantId, cnpj: normalized, name: name ?? normalized })
    .onConflictDoNothing()
    .returning({ id: suppliers.id });
  return created?.id ?? null;
}

/** Writes an extraction and moves the invoice to `extracted`, all or nothing. */
export async function saveExtraction(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  extraction: Extraction,
  chave: string | null,
  summary: string,
): Promise<void> {
  const { fields } = extraction;
  const cnpj = asString(fieldValue(fields, FIELD.supplierCnpj));
  const name = asString(fieldValue(fields, FIELD.supplierName));
  await withTenant(deps.db, input.tenantId, async (tx) => {
    const supplierId = await supplierFor(tx, input.tenantId, cnpj, name);
    await tx.delete(invoiceFields).where(eq(invoiceFields.invoiceId, input.invoiceId));
    await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, input.invoiceId));
    if (fields.length > 0) {
      await tx
        .insert(invoiceFields)
        .values(
          fields.map((f) => ({ ...f, tenantId: input.tenantId, invoiceId: input.invoiceId })),
        );
    }
    if (extraction.items.length > 0) {
      await tx.insert(invoiceItems).values(
        extraction.items.map((item, i) => ({
          ...item,
          line: i + 1,
          tenantId: input.tenantId,
          invoiceId: input.invoiceId,
        })),
      );
    }
    await tx
      .update(invoices)
      .set({
        supplierId,
        supplierCnpj: cnpj ? normalizeCnpj(cnpj) : "",
        supplierName: name ?? "",
        number: asString(fieldValue(fields, FIELD.number)) ?? "",
        series: asString(fieldValue(fields, FIELD.series)),
        issueDate: isoDate(fieldValue(fields, FIELD.issueDate)),
        dueDate: isoDate(fieldValue(fields, FIELD.dueDate)),
        totalCentavos: Math.max(0, asInteger(fieldValue(fields, FIELD.total)) ?? 0),
        linhaDigitavel: asString(fieldValue(fields, FIELD.linhaDigitavel)),
        beneficiaryCnpj: asString(fieldValue(fields, FIELD.beneficiaryCnpj)),
        pixKey: asString(fieldValue(fields, FIELD.pixKey)),
        businessKey: businessKey(fields, chave),
        ...(chave ? { chaveAcesso: chave } : {}),
        llmCostMicroUsd: extraction.costMicroUsd,
      })
      .where(eq(invoices.id, input.invoiceId));
    await advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        actor: SYSTEM_ACTOR,
        at: deps.now(),
        summary,
      },
      ["extracted"],
    );
  });
}

export async function extract(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
): Promise<ExtractResult> {
  const [invoice] = await withTenant(deps.db, input.tenantId, (tx) =>
    tx.select().from(invoices).where(eq(invoices.id, input.invoiceId)),
  );
  if (!invoice)
    throw ApplicationFailure.nonRetryable(`invoice ${input.invoiceId} not found`, "NotFound");
  if (invoice.status !== "received") return { source: invoice.source, failed: false };

  const document = await deps.blobs.get(invoice.documentKey);
  if (!document)
    throw ApplicationFailure.nonRetryable("document missing from storage", "DocumentMissing");

  if (invoice.source === "nfe_xml") {
    const nfe = parseNfeXml(document.toString("utf8"));
    await saveExtraction(
      deps,
      input,
      extractionFromNfe(nfe),
      nfe.chaveAcesso,
      `NF-e ${nfe.number} read from XML`,
    );
    return { source: "nfe_xml", failed: false };
  }

  const extraction = await deps.extractor.extract(
    document,
    invoice.documentMime,
    invoice.documentName,
  );
  await saveExtraction(deps, input, extraction, null, "Fields extracted by the LLM extractor");
  return { source: "llm", failed: false };
}
