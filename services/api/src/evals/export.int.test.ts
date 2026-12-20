import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MemoryBlobStore } from "@ap/blobs";
import { fieldCorrections, invoices, withTenant } from "@ap/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { createHarness, type Harness } from "../test/harness.js";
import { exportCorrections } from "./export.js";

let h: Harness;
let out: string;
const blobs = new MemoryBlobStore();
const pdf = Buffer.from("%PDF-1.4 scanned boleto");

beforeAll(async () => {
  h = await createHarness();
  out = await mkdtemp(path.join(tmpdir(), "ap-evals-"));
  await blobs.put(`${h.tenantId}/${"a".repeat(64)}`, pdf);
  await withTenant(h.database.db, h.tenantId, async (tx) => {
    const insert = async (source: "llm" | "nfe_xml", key: string) => {
      const [row] = await tx
        .insert(invoices)
        .values({
          tenantId: h.tenantId,
          dedupeKey: key,
          status: "validated",
          source,
          supplierName: "Elétrica Paulista Ltda",
          number: "4102",
          documentKey: `${h.tenantId}/${"a".repeat(64)}`,
          documentSha256: "a".repeat(64),
          documentMime: "application/pdf",
          documentName: "boleto.pdf",
          uploadedBy: h.users.analyst.id,
          workflowId: `wf-${key}`,
        })
        .returning({ id: invoices.id });
      if (!row) throw new Error("insert");
      await tx.insert(fieldCorrections).values({
        tenantId: h.tenantId,
        invoiceId: row.id,
        field: "total_centavos",
        previousValue: 78_780,
        correctedValue: 787_800,
        previousConfidence: 0.41,
        correctedBy: h.users.analyst.id,
      });
    };
    await insert("llm", "scan");
    await insert("nfe_xml", "xml");
  });
});

afterAll(async () => {
  await rm(out, { recursive: true, force: true });
  await h.close();
});

describe("exportCorrections", () => {
  it("writes a suite per tenant with the documents the LLM read", async () => {
    const [result, ...rest] = await exportCorrections(h.database.db, blobs, out);
    expect(rest).toEqual([]);
    expect(result).toMatchObject({
      tenant: "Acme Ltda",
      suite: "corrections-acme-ltda",
      scenarios: 1,
    });

    const suite = parse(await readFile(path.join(out, "acme-ltda", "evals.yaml"), "utf8")) as {
      name: string;
      scenarios: { input: { document: string }; expect: unknown[] }[];
    };
    expect(suite.name).toBe("corrections-acme-ltda");
    expect(suite.scenarios).toHaveLength(1);
    expect(suite.scenarios[0]?.expect).toEqual([
      { field_equals: { path: "fields.total_centavos", value: 787_800 } },
    ]);
    const document = suite.scenarios[0]?.input.document ?? "";
    expect(document).toBe(`acme-ltda/documents/${"a".repeat(64)}.pdf`);
    expect(await readFile(path.join(out, document))).toEqual(pdf);
  });
});
