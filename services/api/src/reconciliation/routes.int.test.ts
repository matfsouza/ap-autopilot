import { invoices, payments, withTenant } from "@ap/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../test/deps.js";
import { createHarness, createTenant, type Harness } from "../test/harness.js";
import { multipartFile } from "../test/multipart.js";

let h: Harness;
const NOW = new Date("2026-12-20T15:00:00Z");

beforeAll(async () => {
  h = await createHarness({ config: testConfig({ DEMO_MODE: "true" }), now: () => NOW });
});

afterAll(() => h.close());

let counter = 0;
async function paidInvoice(
  total: number,
  supplierName: string,
  supplierCnpj: string,
  paidAt: string,
) {
  counter++;
  return withTenant(h.database.db, h.tenantId, async (tx) => {
    const [invoice] = await tx
      .insert(invoices)
      .values({
        tenantId: h.tenantId,
        dedupeKey: `r-${counter}`,
        status: "paid",
        source: "llm",
        supplierName,
        supplierCnpj,
        number: String(counter),
        totalCentavos: total,
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "a.pdf",
        uploadedBy: h.users.analyst.id,
        workflowId: `wf-r-${counter}`,
      })
      .returning({ id: invoices.id, workflowId: invoices.workflowId });
    if (!invoice) throw new Error("insert");
    await tx.insert(payments).values({
      tenantId: h.tenantId,
      invoiceId: invoice.id,
      idempotencyKey: `pay:${invoice.id}`,
      amountCentavos: total,
      scheduledFor: paidAt.slice(0, 10),
      status: "paid",
      paidAt: new Date(paidAt),
    });
    return invoice;
  });
}

const ofx = (rows: { fitId: string; amount: string; date: string; memo: string }[]) =>
  `OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKTRANLIST>${rows
    .map(
      (r) =>
        `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${r.date}120000<TRNAMT>${r.amount}<FITID>${r.fitId}<MEMO>${r.memo}</STMTTRN>`,
    )
    .join("")}</BANKTRANLIST></OFX>`;

async function upload(text: string, name = "extrato.ofx") {
  const request = await h.as(h.users.analyst);
  const form = multipartFile(name, text, "application/x-ofx");
  return request({ method: "POST", url: "/api/v1/bank-statements", ...form });
}

describe("POST /bank-statements", () => {
  it("matches, flags ties for a person and signals the workflow", async () => {
    const papelaria = await paidInvoice(
      115_000,
      "Papelaria Fictícia Ltda",
      "11222333000181",
      "2026-12-18T13:00:00Z",
    );
    await paidInvoice(50_000, "Gráfica Um", "11444777000161", "2026-12-18T13:00:00Z");
    await paidInvoice(50_000, "Gráfica Dois", "45723174000110", "2026-12-18T13:00:00Z");

    const res = await upload(
      ofx([
        {
          fitId: "A1",
          amount: "-1150.00",
          date: "20261219",
          memo: "PIX ENVIADO 11.222.333/0001-81",
        },
        { fitId: "A2", amount: "-500.00", date: "20261218", memo: "PIX ENVIADO" },
        { fitId: "A3", amount: "-34.90", date: "20261220", memo: "TARIFA" },
      ]),
    );
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      matched: {
        line: { id: string; amountCentavos: number };
        invoice: { id: string };
        evidence: string;
      }[];
      ambiguous: { line: { amountCentavos: number }; candidates: { supplierName: string }[] }[];
      unmatched: { description: string; amountCentavos: number }[];
      skipped: number;
    }>();
    expect(body.matched).toHaveLength(1);
    expect(body.matched[0]).toMatchObject({
      invoice: { id: papelaria.id },
      evidence: "cnpj",
      line: { amountCentavos: 115_000 },
    });
    expect(body.ambiguous).toHaveLength(1);
    expect(body.ambiguous[0]?.candidates.map((c) => c.supplierName).sort()).toEqual([
      "Gráfica Dois",
      "Gráfica Um",
    ]);
    expect(body.unmatched).toEqual([
      expect.objectContaining({ description: "TARIFA", amountCentavos: 3_490 }),
    ]);
    expect(body.skipped).toBe(0);
    expect(h.workflows.reconciliations).toEqual([
      { workflowId: papelaria.workflowId, bankTransactionId: body.matched[0]?.line.id },
    ]);
  });

  it("skips transactions it already imported and never reconciles a payment twice", async () => {
    const again = await upload(
      ofx([
        {
          fitId: "A1",
          amount: "-1150.00",
          date: "20261219",
          memo: "PIX ENVIADO 11.222.333/0001-81",
        },
      ]),
    );
    expect(again.json()).toMatchObject({ matched: [], ambiguous: [], unmatched: [], skipped: 1 });

    const sameAmountNewLine = await upload(
      ofx([
        {
          fitId: "B1",
          amount: "-1150.00",
          date: "20261219",
          memo: "PIX ENVIADO 11.222.333/0001-81",
        },
      ]),
    );
    expect(sameAmountNewLine.json()).toMatchObject({ matched: [] });
  });

  it("lists imports newest first", async () => {
    const request = await h.as(h.users.manager);
    const res = await request({ method: "GET", url: "/api/v1/reconciliations" });
    const history = res.json<{ fileName: string; matched: number; skipped: number }[]>();
    expect(history).toHaveLength(3);
    expect(history.at(-1)).toMatchObject({ fileName: "extrato.ofx", matched: 1 });
  });

  it("rejects files that are not OFX and statements without debits", async () => {
    expect((await upload("%PDF-1.7", "x.pdf")).statusCode).toBe(415);
    expect((await upload("<OFX></OFX>")).statusCode).toBe(422);
  });
});

describe("GET /demo/sample-statement.ofx", () => {
  it("produces a file the import accepts", async () => {
    await paidInvoice(77_700, "Limpeza Exemplo", "11222333000181", "2026-12-19T13:00:00Z");
    const request = await h.as(h.users.analyst);
    const sample = await request({ method: "GET", url: "/api/v1/demo/sample-statement.ofx" });
    expect(sample.statusCode).toBe(200);
    expect(sample.headers["content-disposition"]).toContain("extrato-exemplo.ofx");
    const res = await upload(sample.body, "extrato-exemplo.ofx");
    expect(res.statusCode).toBe(200);
    expect(res.json<{ unmatched: unknown[] }>().unmatched.length).toBeGreaterThan(0);
  });
});

it("only matches against the uploader's own tenant", async () => {
  const other = await createTenant(h.database, "Other");
  const request = await h.as(other.users.analyst);
  const form = multipartFile(
    "extrato.ofx",
    ofx([{ fitId: "C1", amount: "-777.00", date: "20261219", memo: "PIX ENVIADO" }]),
  );
  const res = await request({ method: "POST", url: "/api/v1/bank-statements", ...form });
  expect(res.json()).toMatchObject({ matched: [], ambiguous: [] });
});
