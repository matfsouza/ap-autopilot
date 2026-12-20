import { stringify } from "yaml";

export interface CorrectedInvoice {
  invoiceId: string;
  supplierName: string;
  number: string;
  /** Path of the copied document, relative to evals/corrections where the target lives. */
  document: string;
  mime: string;
  corrections: { field: string; previous: unknown; corrected: unknown; at: Date }[];
}

const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const slug = (text: string) => slugify(text).slice(0, 40);

/**
 * Folder and suite name per tenant. Tenant names are not unique, and the
 * suite name keys the baseline, so tenants that share a slug get their id
 * appended instead of overwriting each other.
 */
export function tenantSlugs(tenants: readonly { id: string; name: string }[]): Map<string, string> {
  const base = new Map(tenants.map((t) => [t.id, slugify(t.name) || "tenant"]));
  const counts = new Map<string, number>();
  for (const s of base.values()) counts.set(s, (counts.get(s) ?? 0) + 1);
  return new Map(
    [...base].map(([id, s]) => [id, (counts.get(s) ?? 0) > 1 ? `${s}-${id.slice(0, 8)}` : s]),
  );
}

/** Latest correction per field wins: a person may fix the same field twice. */
function finalValues(corrections: CorrectedInvoice["corrections"]) {
  const latest = new Map<string, CorrectedInvoice["corrections"][number]>();
  for (const c of [...corrections].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    latest.set(c.field, c);
  }
  return [...latest.values()].sort((a, b) => a.field.localeCompare(b.field));
}

/**
 * One agent-eval-ci scenario per corrected invoice: the extractor must now
 * return what the person typed. Every field a person had to fix becomes a
 * `field_equals`, so a prompt or model change that regresses it fails CI.
 * `name` must be unique across suites: agent-eval-ci keys the baseline by it.
 */
export function buildSuite(invoices: readonly CorrectedInvoice[], name: string): string {
  const scenarios = invoices
    .map((invoice) => ({ invoice, fields: finalValues(invoice.corrections) }))
    .filter(({ fields }) => fields.length > 0)
    .map(({ invoice, fields }) => ({
      name: `${slug(invoice.supplierName) || "fornecedor"} ${invoice.number || invoice.invoiceId.slice(0, 8)}: ${fields.map((f) => f.field).join(", ")}`,
      input: { document: invoice.document, mime: invoice.mime },
      expect: fields.map((f) => ({
        field_equals: { path: `fields.${f.field}`, value: f.corrected },
      })),
    }));
  const header = [
    "# Written by `npm run export:evals` from fields people corrected in the dashboard.",
    "# Each scenario sends the original document to the extractor and expects the corrected values.",
    "# Documents are real supplier files: review them before committing this folder.",
    "",
  ].join("\n");
  return (
    header +
    stringify(
      {
        name,
        target: { module: "../extractor-target.mjs" },
        runs: 1,
        concurrency: 2,
        timeout_ms: 120_000,
        scenarios,
      },
      { lineWidth: 0 },
    )
  );
}
