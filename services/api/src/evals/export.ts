import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BlobStore } from "@ap/blobs";
import { fieldCorrections, invoices, tenants, withSystem, type Database } from "@ap/db";
import { asc, eq } from "drizzle-orm";
import { buildSuite, tenantSlugs, type CorrectedInvoice } from "./suite.js";

const EXTENSION: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/xml": "xml",
};

export interface ExportResult {
  tenant: string;
  suite: string;
  file: string;
  scenarios: number;
}

/**
 * Exports corrections on documents the LLM read (XML fields come from the
 * NF-e itself and say nothing about the extractor). Runs across tenants as
 * an offline maintenance job, so it uses the system connection.
 */
export async function exportCorrections(
  db: Database,
  blobs: BlobStore,
  outDir: string,
): Promise<ExportResult[]> {
  const rows = await withSystem(db, (tx) =>
    tx
      .select({
        tenantId: invoices.tenantId,
        tenantName: tenants.name,
        invoiceId: invoices.id,
        supplierName: invoices.supplierName,
        number: invoices.number,
        documentKey: invoices.documentKey,
        documentSha256: invoices.documentSha256,
        mime: invoices.documentMime,
        field: fieldCorrections.field,
        previous: fieldCorrections.previousValue,
        corrected: fieldCorrections.correctedValue,
        at: fieldCorrections.createdAt,
      })
      .from(fieldCorrections)
      .innerJoin(invoices, eq(invoices.id, fieldCorrections.invoiceId))
      .innerJoin(tenants, eq(tenants.id, invoices.tenantId))
      .where(eq(invoices.source, "llm"))
      .orderBy(asc(fieldCorrections.createdAt)),
  );

  const byTenant = new Map<
    string,
    { name: string; invoices: Map<string, CorrectedInvoice & { key: string }> }
  >();
  for (const row of rows) {
    const tenant = byTenant.get(row.tenantId) ?? { name: row.tenantName, invoices: new Map() };
    byTenant.set(row.tenantId, tenant);
    const document = `documents/${row.documentSha256}.${EXTENSION[row.mime] ?? "bin"}`;
    const invoice = tenant.invoices.get(row.invoiceId) ?? {
      invoiceId: row.invoiceId,
      supplierName: row.supplierName,
      number: row.number,
      document,
      mime: row.mime,
      key: row.documentKey,
      corrections: [],
    };
    invoice.corrections.push({
      field: row.field,
      previous: row.previous,
      corrected: row.corrected,
      at: row.at,
    });
    tenant.invoices.set(row.invoiceId, invoice);
  }

  const slugs = tenantSlugs([...byTenant].map(([id, t]) => ({ id, name: t.name })));
  const results: ExportResult[] = [];
  for (const [tenantId, tenant] of byTenant) {
    const slug = slugs.get(tenantId) ?? tenantId;
    const dir = path.join(outDir, slug);
    await mkdir(path.join(dir, "documents"), { recursive: true });
    const scenarios = [...tenant.invoices.values()].map((invoice) => ({
      ...invoice,
      document: `${slug}/${invoice.document}`,
    }));
    for (const invoice of scenarios) {
      const data = await blobs.get(invoice.key);
      if (data) await writeFile(path.join(outDir, invoice.document), data);
    }
    const suite = `corrections-${slug}`;
    const file = path.join(dir, "evals.yaml");
    await writeFile(file, buildSuite(scenarios, suite));
    results.push({ tenant: tenant.name, suite, file, scenarios: scenarios.length });
  }
  return results;
}
