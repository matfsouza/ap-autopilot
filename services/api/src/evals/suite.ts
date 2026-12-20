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

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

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
 */
export function buildSuite(invoices: readonly CorrectedInvoice[]): string {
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
        name: "extractor-corrections",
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
