import { appendAudit, checkResults, invoices, withTenant } from "@ap/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildNfeXml } from "../../../../packages/domain/test/support/nfe-builder.js";
import { RecordingWorkflowGateway } from "../workflows/gateway.js";
import { createHarness, createTenant, type Harness } from "../test/harness.js";
import { multipartFile } from "../test/multipart.js";

let h: Harness;
const workflows = new RecordingWorkflowGateway();
const PDF = Buffer.from("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF");

beforeAll(async () => {
  h = await createHarness({ workflows });
});

afterAll(() => h.close());

async function upload(name: string, data: Buffer | string, as = h.users.analyst) {
  const request = await h.as(as);
  return request({ method: "POST", url: "/api/v1/invoices", ...multipartFile(name, data) });
}

describe("POST /invoices", () => {
  it("accepts an NF-e XML, reads it right away and starts its workflow", async () => {
    const res = await upload("nfe-1234.xml", buildNfeXml());
    expect(res.statusCode).toBe(202);
    const { id, status } = res.json();
    expect(status).toBe("received");

    const started = workflows.started.find((s) => s.invoiceId === id);
    expect(started?.workflowId).toMatch(new RegExp(`^invoice-${h.tenantId}-nfe:\\d{44}$`));

    const request = await h.as(h.users.analyst);
    const detail = (await request({ method: "GET", url: `/api/v1/invoices/${id}` })).json();
    expect(detail).toMatchObject({
      source: "nfe_xml",
      supplierCnpj: "11222333000181",
      number: "1234",
      totalCentavos: 115_000,
      timeline: [{ type: "invoice.received", summary: "NF-e 1234 received via upload" }],
    });
  });

  it("answers 409 with the existing id when the same NF-e arrives twice", async () => {
    const xml = buildNfeXml({ number: "777" });
    const first = await upload("a.xml", xml);
    const again = await upload("copy-of-a.xml", xml);
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({
      type: "urn:ap-autopilot:problem:duplicate-invoice",
      invoiceId: first.json().id,
    });
  });

  it("accepts a PDF and leaves extraction to the workflow", async () => {
    const res = await upload("danfe.pdf", PDF);
    expect(res.statusCode).toBe(202);
    const [row] = await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, res.json().id)),
    );
    expect(row).toMatchObject({
      source: "llm",
      documentMime: "application/pdf",
      businessKey: null,
    });
  });

  it("judges the type by the bytes, not the file name", async () => {
    const res = await upload("invoice.pdf", "MZ\x90\x00 this is an exe");
    expect(res.statusCode).toBe(415);
  });

  it("rejects XML that is not an NF-e with 422", async () => {
    const res = await upload("x.xml", '<?xml version="1.0"?><note>hi</note>');
    expect(res.statusCode).toBe(422);
  });

  it("refuses XML with a DOCTYPE (XXE)", async () => {
    const xxe =
      '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><nfeProc>&e;</nfeProc>';
    expect((await upload("xxe.xml", xxe)).statusCode).toBe(422);
  });

  it("refuses files over the upload limit with 413", async () => {
    const big = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(10 * 1024 * 1024 + 1)]);
    expect((await upload("big.pdf", big)).statusCode).toBe(413);
  });

  it("requires a session", async () => {
    const res = await h.app.inject({
      method: "POST",
      url: "/api/v1/invoices",
      ...multipartFile("a.pdf", PDF),
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("GET /invoices", () => {
  it("pages through results with a cursor and no duplicates", async () => {
    const request = await h.as(h.users.manager);
    for (let i = 0; i < 5; i++)
      await upload(`p${i}.xml`, buildNfeXml({ number: String(5000 + i) }));
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = `/api/v1/invoices?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const page: { items: { id: string }[]; nextCursor: string | null } = (
        await request({ method: "GET", url })
      ).json();
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThanOrEqual(5);
  });

  it("allows the dashboard's page of 200 and refuses more", async () => {
    const request = await h.as(h.users.manager);
    expect((await request({ method: "GET", url: "/api/v1/invoices?limit=200" })).statusCode).toBe(
      200,
    );
    expect((await request({ method: "GET", url: "/api/v1/invoices?limit=201" })).statusCode).toBe(
      400,
    );
  });

  it("filters by status and searches by number", async () => {
    const request = await h.as(h.users.manager);
    const byStatus = (await request({ method: "GET", url: "/api/v1/invoices?status=paid" })).json();
    expect(byStatus.items).toEqual([]);
    const search = (await request({ method: "GET", url: "/api/v1/invoices?q=5003" })).json();
    expect(search.items.map((i: { number: string }) => i.number)).toEqual(["5003"]);
  });

  it("lists failed check codes as flags", async () => {
    const { id } = (await upload("flag.xml", buildNfeXml({ number: "8800" }))).json();
    await withTenant(h.database.db, h.tenantId, async (tx) => {
      await tx.insert(checkResults).values([
        {
          tenantId: h.tenantId,
          invoiceId: id,
          code: "new_supplier",
          passed: false,
          severity: "review",
          reason: "x",
        },
        {
          tenantId: h.tenantId,
          invoiceId: id,
          code: "duplicate",
          passed: true,
          severity: "info",
          reason: "ok",
        },
      ]);
      await appendAudit(tx, {
        tenantId: h.tenantId,
        invoiceId: id,
        type: "x",
        actor: "system",
        occurredAt: new Date(),
      });
    });
    const request = await h.as(h.users.manager);
    const list = (await request({ method: "GET", url: "/api/v1/invoices?q=8800" })).json();
    expect(list.items[0].flags).toEqual(["new_supplier"]);
  });

  it("rejects a forged cursor with 400", async () => {
    const request = await h.as(h.users.manager);
    expect(
      (await request({ method: "GET", url: "/api/v1/invoices?cursor=garbage" })).statusCode,
    ).toBe(400);
  });

  it("never shows another tenant's invoices", async () => {
    const other = await createTenant(h.database, "Globex");
    const request = await h.as(other.users.manager);
    expect((await request({ method: "GET", url: "/api/v1/invoices" })).json().items).toEqual([]);
    const someId = workflows.started[0]?.invoiceId;
    expect((await request({ method: "GET", url: `/api/v1/invoices/${someId}` })).statusCode).toBe(
      404,
    );
  });
});

describe("GET /invoices/:id/document", () => {
  it("returns the original bytes as an attachment", async () => {
    const { id } = (
      await upload("nota fiscal ção.pdf", Buffer.concat([PDF, Buffer.from("x")]))
    ).json();
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: `/api/v1/invoices/${id}/document` });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toContain("attachment;");
    expect(res.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
