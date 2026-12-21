import { createHmac } from "node:crypto";
import { invoices, paymentEvents, payments, withTenant } from "@ap/db";
import { FakePaymentProvider } from "@ap/workflows";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, createTenant, type Harness } from "../test/harness.js";
import { TEST_WEBHOOK_SECRET } from "../test/deps.js";

let h: Harness;
const provider = new FakePaymentProvider({ webhookSecret: TEST_WEBHOOK_SECRET });

beforeAll(async () => {
  h = await createHarness();
});

afterAll(() => h.close());

let counter = 0;
async function paymentFor(
  status: "scheduled" | "payment_failed",
  options: { tenantId?: string; uploadedBy?: string; total?: number } = {},
) {
  counter++;
  const tenantId = options.tenantId ?? h.tenantId;
  const workflowId = `wf-pay-${counter}`;
  const providerPaymentId = `fake_${counter}`;
  return withTenant(h.database.db, tenantId, async (tx) => {
    const [invoice] = await tx
      .insert(invoices)
      .values({
        tenantId,
        dedupeKey: `pay-${counter}`,
        status,
        source: "nfe_xml",
        supplierCnpj: "11222333000181",
        number: String(counter),
        totalCentavos: options.total ?? 115_000,
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/xml",
        documentName: "a.xml",
        uploadedBy: options.uploadedBy ?? h.users.analyst.id,
        workflowId,
      })
      .returning({ id: invoices.id });
    if (!invoice) throw new Error("invoice");
    const [payment] = await tx
      .insert(payments)
      .values({
        tenantId,
        invoiceId: invoice.id,
        idempotencyKey: `pay:${invoice.id}`,
        amountCentavos: options.total ?? 115_000,
        scheduledFor: "2027-01-15",
        status: status === "payment_failed" ? "failed" : "processing",
        method: "ted",
        provider: "fake",
        providerPaymentId,
        failureReason: status === "payment_failed" ? "Destination account is closed" : null,
      })
      .returning({ id: payments.id });
    if (!payment) throw new Error("payment");
    return { invoiceId: invoice.id, paymentId: payment.id, workflowId, providerPaymentId };
  });
}

const deliver = (body: string, headers: Record<string, string>) =>
  h.app.inject({
    method: "POST",
    url: "/api/v1/integrations/payments/webhook",
    headers: { "content-type": "application/json", ...headers },
    payload: body,
  });

const eventsOf = (tenantId: string, paymentId: string) =>
  withTenant(h.database.db, tenantId, (tx) =>
    tx.select().from(paymentEvents).where(eq(paymentEvents.paymentId, paymentId)),
  );

describe("payment webhook", () => {
  it("records a signed event and tells the invoice's workflow", async () => {
    const p = await paymentFor("scheduled");
    const hook = provider.webhook({ id: "evt-1", paymentId: p.providerPaymentId, status: "paid" });
    const res = await deliver(hook.body, hook.headers);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ outcome: "recorded" });
    expect(h.workflows.paymentUpdates).toContainEqual({
      workflowId: p.workflowId,
      eventId: "evt-1",
    });
    expect(await eventsOf(h.tenantId, p.paymentId)).toMatchObject([
      { provider: "fake", providerEventId: "evt-1", status: "paid" },
    ]);
  });

  it("does nothing the second time the same event arrives", async () => {
    const p = await paymentFor("scheduled");
    const hook = provider.webhook({ id: "evt-2", paymentId: p.providerPaymentId, status: "paid" });
    await deliver(hook.body, hook.headers);
    const before = h.workflows.paymentUpdates.length;
    const again = await deliver(hook.body, hook.headers);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ outcome: "duplicate" });
    expect(h.workflows.paymentUpdates.length).toBe(before);
    expect(await eventsOf(h.tenantId, p.paymentId)).toHaveLength(1);
  });

  it("does not wake the workflow for an event that changes nothing", async () => {
    const p = await paymentFor("scheduled");
    const hook = provider.webhook({
      id: "evt-3",
      paymentId: p.providerPaymentId,
      status: "processing",
    });
    const before = h.workflows.paymentUpdates.length;
    expect((await deliver(hook.body, hook.headers)).json()).toEqual({ outcome: "recorded" });
    expect(h.workflows.paymentUpdates.length).toBe(before);
  });

  it("answers 401 to an unsigned or badly signed event and stores nothing", async () => {
    const p = await paymentFor("scheduled");
    const hook = provider.webhook({ id: "evt-4", paymentId: p.providerPaymentId, status: "paid" });
    const forged = new FakePaymentProvider({ webhookSecret: "guessed" }).webhook({
      id: "evt-4",
      paymentId: p.providerPaymentId,
      status: "paid",
    });
    expect((await deliver(hook.body, {})).statusCode).toBe(401);
    expect((await deliver(forged.body, forged.headers)).statusCode).toBe(401);
    const tampered = hook.body.replace('"paid"', '"failed"');
    expect((await deliver(tampered, hook.headers)).statusCode).toBe(401);
    expect(await eventsOf(h.tenantId, p.paymentId)).toHaveLength(0);
  });

  it("answers 400 to a signed body it cannot read", async () => {
    const body = JSON.stringify({ hello: "world" });
    const signature = createHmac("sha256", TEST_WEBHOOK_SECRET).update(body).digest("hex");
    expect((await deliver(body, { "x-fake-signature": signature })).statusCode).toBe(400);
  });

  it("acknowledges an event for a payment it does not know, so the provider stops sending it", async () => {
    const hook = provider.webhook({ id: "evt-5", paymentId: "fake_unknown", status: "paid" });
    expect((await deliver(hook.body, hook.headers)).json()).toEqual({ outcome: "ignored" });
  });

  it("finds the right tenant without a session", async () => {
    const other = await createTenant(h.database, "Globex");
    const p = await paymentFor("scheduled", {
      tenantId: other.tenantId,
      uploadedBy: other.users.analyst.id,
    });
    const hook = provider.webhook({ id: "evt-6", paymentId: p.providerPaymentId, status: "paid" });
    expect((await deliver(hook.body, hook.headers)).json()).toEqual({ outcome: "recorded" });
    expect(await eventsOf(other.tenantId, p.paymentId)).toHaveLength(1);
    expect(await eventsOf(h.tenantId, p.paymentId)).toHaveLength(0);
  });

  it("stores nothing when the workflow cannot be told, so the redelivery counts", async () => {
    const p = await paymentFor("scheduled");
    const hook = provider.webhook({ id: "evt-7", paymentId: p.providerPaymentId, status: "paid" });
    h.workflows.failNextSignal = new Error("temporal is down");
    expect((await deliver(hook.body, hook.headers)).statusCode).toBe(500);
    expect(await eventsOf(h.tenantId, p.paymentId)).toHaveLength(0);
    expect((await deliver(hook.body, hook.headers)).json()).toEqual({ outcome: "recorded" });
  });
});

describe("retry a failed payment", () => {
  const retry = async (user: keyof Harness["users"], invoiceId: string) =>
    (await h.as(h.users[user]))({
      method: "POST",
      url: `/api/v1/invoices/${invoiceId}/payment/retry`,
    });

  it("sends a failed payment again for an approver", async () => {
    const p = await paymentFor("payment_failed");
    const res = await retry("manager", p.invoiceId);
    expect(res.statusCode).toBe(200);
    expect(h.workflows.retries).toContainEqual({
      workflowId: p.workflowId,
      userId: h.users.manager.id,
    });
  });

  it("keeps the person who registered the invoice out", async () => {
    const p = await paymentFor("payment_failed", { uploadedBy: h.users.manager.id });
    const res = await retry("manager", p.invoiceId);
    expect(res.statusCode).toBe(403);
    expect(res.json().detail).toMatch(/You registered this invoice/);
  });

  it("refuses an amount above the person's limit", async () => {
    const p = await paymentFor("payment_failed", { total: 6_000_000 });
    const res = await retry("manager", p.invoiceId);
    expect(res.statusCode).toBe(403);
    expect(res.json().detail).toBe("This amount is above your approval limit");
  });

  it("answers 409 when the payment has not failed", async () => {
    const p = await paymentFor("scheduled");
    expect((await retry("director", p.invoiceId)).statusCode).toBe(409);
  });

  it("is only for managers and directors", async () => {
    const p = await paymentFor("payment_failed");
    expect((await retry("analyst", p.invoiceId)).statusCode).toBe(403);
  });

  it("shows the failure on the invoice", async () => {
    const p = await paymentFor("payment_failed");
    const request = await h.as(h.users.manager);
    const res = await request({ method: "GET", url: `/api/v1/invoices/${p.invoiceId}` });
    expect(res.json()).toMatchObject({
      status: "payment_failed",
      payment: {
        status: "failed",
        method: "ted",
        provider: "fake",
        providerPaymentId: p.providerPaymentId,
        failureReason: "Destination account is closed",
        attempt: 1,
      },
    });
  });
});
