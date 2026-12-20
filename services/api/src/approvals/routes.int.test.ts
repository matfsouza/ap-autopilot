import { createHmac } from "node:crypto";
import { fieldCorrections, invoiceFields, invoices, users, withSystem, withTenant } from "@ap/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InProcessWorkflows } from "../test/in-process-workflows.js";
import { createHarness, type Harness } from "../test/harness.js";
import { testConfig } from "../test/deps.js";

let h: Harness;
let wf: InProcessWorkflows;
const SLACK_SECRET = "slack-signing-secret-for-tests";
const now = () => new Date("2026-12-20T12:00:00Z");

beforeAll(async () => {
  h = await createHarness({ config: testConfig({ SLACK_SIGNING_SECRET: SLACK_SECRET }), now });
  wf = new InProcessWorkflows(h.database.db, now);
  // The app holds the harness gateway, so route its decisions through the real activity.
  Object.assign(h.workflows, { decide: wf.decide.bind(wf) });
});

afterAll(() => h.close());

let counter = 0;
async function invoice(status: "pending_approval" | "needs_review", total = 115_000) {
  counter++;
  const workflowId = `wf-${counter}`;
  const [row] = await withTenant(h.database.db, h.tenantId, (tx) =>
    tx
      .insert(invoices)
      .values({
        tenantId: h.tenantId,
        dedupeKey: `k-${counter}`,
        status,
        source: "llm",
        supplierCnpj: "11222333000181",
        number: String(counter),
        totalCentavos: total,
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "a.pdf",
        uploadedBy: h.users.analyst.id,
        workflowId,
      })
      .returning({ id: invoices.id }),
  );
  if (!row) throw new Error("insert");
  wf.register(workflowId, h.tenantId, row.id);
  return { id: row.id, workflowId };
}

describe("approve and reject", () => {
  it("approves within the manager's limit", async () => {
    const { id } = await invoice("pending_approval");
    const request = await h.as(h.users.manager);
    const res = await request({
      method: "POST",
      url: `/api/v1/invoices/${id}/approve`,
      payload: { comment: "ok" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id, status: "approved", outcome: "approved" });
  });

  it("answers 403 with the reason when the amount is above the limit", async () => {
    const { id } = await invoice("pending_approval", 6_000_000);
    const request = await h.as(h.users.manager);
    const res = await request({
      method: "POST",
      url: `/api/v1/invoices/${id}/approve`,
      payload: {},
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().detail).toBe("This amount is above your approval limit");
  });

  it("lets a manager reject above their limit", async () => {
    const { id } = await invoice("pending_approval", 6_000_000);
    const request = await h.as(h.users.manager);
    const res = await request({
      method: "POST",
      url: `/api/v1/invoices/${id}/reject`,
      payload: { reason: "duplicated order" },
    });
    expect(res.json()).toMatchObject({ status: "rejected" });
  });

  it("does not let analysts approve at all", async () => {
    const { id } = await invoice("pending_approval");
    const request = await h.as(h.users.analyst);
    expect(
      (await request({ method: "POST", url: `/api/v1/invoices/${id}/approve`, payload: {} }))
        .statusCode,
    ).toBe(403);
  });

  it("refuses the person who registered the invoice even if they are a director", async () => {
    const { id } = await invoice("pending_approval");
    await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.update(invoices).set({ uploadedBy: h.users.director.id }).where(eq(invoices.id, id)),
    );
    const request = await h.as(h.users.director);
    const res = await request({
      method: "POST",
      url: `/api/v1/invoices/${id}/approve`,
      payload: {},
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().detail).toMatch(/You registered this invoice/);
  });

  it("answers 409 when the invoice is not waiting for approval", async () => {
    const { id } = await invoice("needs_review");
    const request = await h.as(h.users.manager);
    expect(
      (await request({ method: "POST", url: `/api/v1/invoices/${id}/approve`, payload: {} }))
        .statusCode,
    ).toBe(409);
  });

  it("requires a reason to reject", async () => {
    const { id } = await invoice("pending_approval");
    const request = await h.as(h.users.manager);
    expect(
      (await request({ method: "POST", url: `/api/v1/invoices/${id}/reject`, payload: {} }))
        .statusCode,
    ).toBe(400);
  });
});

describe("PATCH /invoices/:id/fields", () => {
  it("stores the correction, updates the invoice and signals the workflow", async () => {
    const { id, workflowId } = await invoice("needs_review");
    await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.insert(invoiceFields).values({
        tenantId: h.tenantId,
        invoiceId: id,
        name: "total_centavos",
        value: 11_500,
        confidence: 0.41,
        evidence: "R$ 115,00?",
        source: "llm",
      }),
    );
    const request = await h.as(h.users.analyst);
    const res = await request({
      method: "PATCH",
      url: `/api/v1/invoices/${id}/fields`,
      payload: { field: "total_centavos", value: 115_000 },
    });
    expect(res.statusCode).toBe(200);

    const [row] = await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, id)),
    );
    const [correction] = await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.select().from(fieldCorrections).where(eq(fieldCorrections.invoiceId, id)),
    );
    expect(row?.totalCentavos).toBe(115_000);
    expect(correction).toMatchObject({
      field: "total_centavos",
      previousValue: 11_500,
      correctedValue: 115_000,
      previousConfidence: 0.41,
    });
    expect(h.workflows.corrections).toContainEqual({ workflowId, userId: h.users.analyst.id });
  });

  it("rejects a CNPJ with wrong check digits", async () => {
    const { id } = await invoice("needs_review");
    const request = await h.as(h.users.analyst);
    const res = await request({
      method: "PATCH",
      url: `/api/v1/invoices/${id}/fields`,
      payload: { field: "supplier_cnpj", value: "11.222.333/0001-80" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().detail).toMatch(/check digits/);
  });

  it("refuses unknown fields", async () => {
    const { id } = await invoice("needs_review");
    const request = await h.as(h.users.analyst);
    const res = await request({
      method: "PATCH",
      url: `/api/v1/invoices/${id}/fields`,
      payload: { field: "status", value: "paid" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("only corrects invoices that are in review", async () => {
    const { id } = await invoice("pending_approval");
    const request = await h.as(h.users.analyst);
    const res = await request({
      method: "PATCH",
      url: `/api/v1/invoices/${id}/fields`,
      payload: { field: "invoice_number", value: "77" },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe("Slack interactions", () => {
  const sign = (body: string, ts = String(now().getTime() / 1000)) => ({
    "x-slack-request-timestamp": ts,
    "x-slack-signature": `v0=${createHmac("sha256", SLACK_SECRET).update(`v0:${ts}:${body}`).digest("hex")}`,
    "content-type": "application/x-www-form-urlencoded",
  });
  const payload = (invoiceId: string, actionId = "approve", slackUser = "U_MANAGER") =>
    `payload=${encodeURIComponent(JSON.stringify({ type: "block_actions", user: { id: slackUser }, actions: [{ action_id: actionId, value: invoiceId }] }))}`;

  beforeAll(async () => {
    await withSystem(h.database.db, (tx) =>
      tx.update(users).set({ slackUserId: "U_MANAGER" }).where(eq(users.id, h.users.manager.id)),
    );
  });

  it("approves from a signed button click", async () => {
    const { id } = await invoice("pending_approval");
    const body = payload(id);
    const res = await h.app.inject({
      method: "POST",
      url: "/api/v1/integrations/slack/interactions",
      headers: sign(body),
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().text).toMatch(/approved/);
  });

  it("rejects an unsigned request with 401", async () => {
    const { id } = await invoice("pending_approval");
    const body = payload(id);
    const res = await h.app.inject({
      method: "POST",
      url: "/api/v1/integrations/slack/interactions",
      headers: { ...sign(body), "x-slack-signature": "v0=00" },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
  });

  it("tells unlinked Slack users what is wrong instead of failing", async () => {
    const { id } = await invoice("pending_approval");
    const body = payload(id, "approve", "U_STRANGER");
    const res = await h.app.inject({
      method: "POST",
      url: "/api/v1/integrations/slack/interactions",
      headers: sign(body),
      payload: body,
    });
    expect(res.json().text).toMatch(/not linked/);
  });
});
