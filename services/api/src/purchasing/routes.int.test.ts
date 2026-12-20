import { auditEvents, invoices, withTenant } from "@ap/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../test/harness.js";

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});

afterAll(() => h.close());

async function createSupplier(cnpj: string, extra: Record<string, unknown> = {}) {
  const request = await h.as(h.users.analyst);
  return request({
    method: "POST",
    url: "/api/v1/suppliers",
    payload: { cnpj, name: "Papelaria Fictícia Ltda", ...extra },
  });
}

describe("suppliers", () => {
  it("registers a supplier with a normalised CNPJ and Pix key", async () => {
    const res = await createSupplier("11.222.333/0001-81", { pixKey: "Financeiro@Papelaria.dev" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      cnpj: "11222333000181",
      pixKey: "financeiro@papelaria.dev",
      bankDetailsChangedAt: expect.any(String),
    });
  });

  it("refuses a duplicate CNPJ and bad check digits", async () => {
    expect((await createSupplier("11222333000181")).statusCode).toBe(409);
    expect((await createSupplier("11222333000182")).statusCode).toBe(400);
  });

  it("wants bank code, agency and account together", async () => {
    const res = await createSupplier("11444777000161", { bankCode: "341" });
    expect(res.statusCode).toBe(400);
  });

  it("finds suppliers by CNPJ digits", async () => {
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: "/api/v1/suppliers?q=2223" });
    expect(res.json<{ items: { cnpj: string }[] }>().items.map((s) => s.cnpj)).toEqual([
      "11222333000181",
    ]);
  });
});

describe("bank detail changes", () => {
  it("are manager-only, audited without full numbers, and block that manager's approvals", async () => {
    const created = (await createSupplier("45723174000110")).json<{ id: string }>();
    const analyst = await h.as(h.users.analyst);
    const payload = { pixKey: null, bankCode: "341", bankAgency: "0001", bankAccount: "1234567-8" };
    const url = `/api/v1/suppliers/${created.id}/bank-details`;
    expect((await analyst({ method: "PUT", url, payload })).statusCode).toBe(403);

    const manager = await h.as(h.users.manager);
    const res = await manager({ method: "PUT", url, payload });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ bankAccount: "1234567-8" });

    const [event] = await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.select().from(auditEvents).where(eq(auditEvents.type, "supplier.bank_details_changed")),
    );
    expect(event?.payload).toMatchObject({ bankAccount: "…67-8" });
    expect(JSON.stringify(event?.payload)).not.toContain("1234567");

    const [invoice] = await withTenant(h.database.db, h.tenantId, (tx) =>
      tx
        .insert(invoices)
        .values({
          tenantId: h.tenantId,
          dedupeKey: "sod-bank",
          status: "pending_approval",
          source: "llm",
          supplierId: created.id,
          totalCentavos: 10_000,
          documentKey: "k",
          documentSha256: "0".repeat(64),
          documentMime: "application/pdf",
          documentName: "a.pdf",
          uploadedBy: h.users.analyst.id,
          workflowId: "wf-sod-bank",
        })
        .returning({ id: invoices.id }),
    );
    const approve = await manager({
      method: "POST",
      url: `/api/v1/invoices/${invoice?.id}/approve`,
      payload: {},
    });
    expect(approve.statusCode).toBe(403);
    expect(approve.json<{ detail: string }>().detail).toContain("bank details");
  });
});

describe("purchase orders and receipts", () => {
  let orderId: string;

  it("computes the total from the lines and refuses analysts", async () => {
    const supplier = (await createSupplier("11444777000161")).json<{ id: string }>();
    const body = {
      supplierId: supplier.id,
      number: "PO-2026-0042",
      items: [
        {
          code: "A4",
          description: "Papel A4 500 folhas",
          quantity: "10",
          unitPriceCentavos: 2_990,
        },
        { description: "Toner", quantity: "2.5", unitPriceCentavos: 33_333 },
      ],
    };
    const analyst = await h.as(h.users.analyst);
    expect(
      (await analyst({ method: "POST", url: "/api/v1/purchase-orders", payload: body })).statusCode,
    ).toBe(403);

    const manager = await h.as(h.users.manager);
    const res = await manager({ method: "POST", url: "/api/v1/purchase-orders", payload: body });
    expect(res.statusCode).toBe(201);
    const order = res.json<{ id: string; totalCentavos: number; status: string }>();
    expect(order).toMatchObject({ totalCentavos: 29_900 + 83_333, status: "open" });
    orderId = order.id;

    const again = await manager({ method: "POST", url: "/api/v1/purchase-orders", payload: body });
    expect(again.statusCode).toBe(409);
  });

  it("rejects float quantities", async () => {
    const manager = await h.as(h.users.manager);
    const res = await manager({
      method: "POST",
      url: "/api/v1/purchase-orders",
      payload: {
        supplierId: orderId,
        number: "PO-x",
        items: [{ description: "x", quantity: 1.5, unitPriceCentavos: 1 }],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("tracks partial and full receipts and never over-receives", async () => {
    const analyst = await h.as(h.users.analyst);
    const url = `/api/v1/purchase-orders/${orderId}/receipts`;
    const partial = await analyst({
      method: "POST",
      url,
      payload: { items: [{ line: 1, quantity: "4" }] },
    });
    expect(partial.statusCode).toBe(201);

    const over = await analyst({
      method: "POST",
      url,
      payload: { items: [{ line: 1, quantity: "6.0001" }] },
    });
    expect(over.statusCode).toBe(422);
    const unknown = await analyst({
      method: "POST",
      url,
      payload: { items: [{ line: 9, quantity: "1" }] },
    });
    expect(unknown.statusCode).toBe(422);

    const list = async () =>
      (await analyst({ method: "GET", url: "/api/v1/purchase-orders" }))
        .json<{
          items: { id: string; status: string; items: { receivedQuantity: string }[] }[];
        }>()
        .items.find((o) => o.id === orderId);
    expect(await list()).toMatchObject({
      status: "partially_received",
      items: [{ receivedQuantity: "4" }, { receivedQuantity: "0" }],
    });

    await analyst({
      method: "POST",
      url,
      payload: {
        items: [
          { line: 1, quantity: "6" },
          { line: 2, quantity: "2.5" },
        ],
      },
    });
    expect(await list()).toMatchObject({ status: "received" });
  });
});
