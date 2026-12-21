import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isUniqueViolation } from "./errors.js";
import { auditEvents, invoiceFields, invoices, paymentEvents, payments } from "./schema/index.js";
import { withTenant } from "./tenant.js";
import { createTestDatabase, type TestDatabase } from "./testing.js";
import { eq } from "drizzle-orm";
import { insertTenant, postgresMessage } from "./test/fixtures.js";

let t: TestDatabase;
let ctx: Awaited<ReturnType<typeof insertTenant>>;
let invoiceId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await insertTenant(t.db, "Acme");
  const [invoice] = await withTenant(t.db, ctx.tenant.id, (tx) =>
    tx
      .insert(invoices)
      .values({
        tenantId: ctx.tenant.id,
        dedupeKey: "11222333000181:123:1:150000",
        source: "llm",
        totalCentavos: 150_000,
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "nota.pdf",
        workflowId: "invoice-1",
      })
      .returning(),
  );
  if (!invoice) throw new Error("invoice insert returned nothing");
  invoiceId = invoice.id;
});

afterAll(() => t.drop());

const payment = (key: string) => ({
  tenantId: ctx.tenant.id,
  invoiceId,
  idempotencyKey: key,
  amountCentavos: 150_000,
  scheduledFor: "2027-01-10",
});

describe("database invariants", () => {
  it("never stores a second payment for the same invoice", async () => {
    await withTenant(t.db, ctx.tenant.id, (tx) => tx.insert(payments).values(payment("pay-1")));
    const second = withTenant(t.db, ctx.tenant.id, (tx) =>
      tx.insert(payments).values(payment("pay-2")),
    );
    await expect(second).rejects.toSatisfy((e: unknown) =>
      isUniqueViolation(e, "payments_invoice_id_key"),
    );
  });

  it("rejects duplicate invoices by dedupe key within a tenant", async () => {
    const again = withTenant(t.db, ctx.tenant.id, (tx) =>
      tx.insert(invoices).values({
        tenantId: ctx.tenant.id,
        dedupeKey: "11222333000181:123:1:150000",
        source: "llm",
        documentKey: "k2",
        documentSha256: "1".repeat(64),
        documentMime: "application/pdf",
        documentName: "nota-copia.pdf",
        workflowId: "invoice-2",
      }),
    );
    await expect(again).rejects.toSatisfy((e: unknown) => isUniqueViolation(e));
  });

  it("stores every money column as an integer type", async () => {
    const columns = await t.db.execute<{ data_type: string }>(
      sql`select data_type from information_schema.columns
          where table_schema = 'public' and column_name like '%centavos'`,
    );
    expect(columns.length).toBeGreaterThanOrEqual(9);
    expect(new Set(columns.map((c) => c.data_type))).toEqual(new Set(["bigint"]));
  });

  it("keeps json strings that look like numbers as strings", async () => {
    const linha = "34191091233456781234156789012301815000000115000";
    await withTenant(t.db, ctx.tenant.id, (tx) =>
      tx.insert(invoiceFields).values([
        {
          tenantId: ctx.tenant.id,
          invoiceId,
          name: "linha_digitavel",
          value: linha,
          confidence: 1,
          source: "llm",
        },
        {
          tenantId: ctx.tenant.id,
          invoiceId,
          name: "series",
          value: "001",
          confidence: 1,
          source: "llm",
        },
      ]),
    );
    const rows = await withTenant(t.db, ctx.tenant.id, (tx) => tx.select().from(invoiceFields));
    expect(rows.map((r) => r.value).sort()).toEqual(["001", linha]);
  });

  it("keeps the audit log append-only", async () => {
    await withTenant(t.db, ctx.tenant.id, (tx) =>
      tx.insert(auditEvents).values({
        tenantId: ctx.tenant.id,
        seq: 1,
        type: "invoice.received",
        actor: "system",
        payload: {},
        prevHash: "0".repeat(64),
        hash: "a".repeat(64),
        occurredAt: new Date(),
      }),
    );
    const asApp = await postgresMessage(
      withTenant(t.db, ctx.tenant.id, (tx) => tx.update(auditEvents).set({ type: "tampered" })),
    );
    const asOwner = await postgresMessage(t.db.execute(sql`delete from audit_events`));
    expect(asApp).toMatch(/permission denied/);
    expect(asOwner).toMatch(/append-only/);
  });

  it("stores each provider event once and only for its own tenant", async () => {
    const [stored] = await withTenant(t.db, ctx.tenant.id, (tx) =>
      tx
        .update(payments)
        .set({ provider: "fake", providerPaymentId: "fake_1", status: "processing" })
        .where(eq(payments.invoiceId, invoiceId))
        .returning(),
    );
    if (!stored) throw new Error("payment");
    const event = {
      tenantId: ctx.tenant.id,
      paymentId: stored.id,
      provider: "fake",
      providerEventId: "evt-1",
      providerPaymentId: "fake_1",
      status: "paid" as const,
    };
    await withTenant(t.db, ctx.tenant.id, (tx) => tx.insert(paymentEvents).values(event));
    const again = withTenant(t.db, ctx.tenant.id, (tx) => tx.insert(paymentEvents).values(event));
    await expect(again).rejects.toSatisfy((e: unknown) =>
      isUniqueViolation(e, "payment_events_provider_provider_event_id_key"),
    );
    const other = await insertTenant(t.db, "Globex");
    const seen = await withTenant(t.db, other.tenant.id, (tx) => tx.select().from(paymentEvents));
    expect(seen).toEqual([]);
    const smuggled = await postgresMessage(
      withTenant(t.db, other.tenant.id, (tx) =>
        tx.insert(paymentEvents).values({ ...event, providerEventId: "evt-2" }),
      ),
    );
    expect(smuggled).toMatch(/row-level security/);
  });

  it("never lets two payments claim the same provider id", async () => {
    const [second] = await withTenant(t.db, ctx.tenant.id, (tx) =>
      tx
        .insert(invoices)
        .values({
          tenantId: ctx.tenant.id,
          dedupeKey: "11222333000181:124:1:150000",
          source: "llm",
          totalCentavos: 150_000,
          documentKey: "k",
          documentSha256: "0".repeat(64),
          documentMime: "application/pdf",
          documentName: "nota2.pdf",
          workflowId: "invoice-2",
        })
        .returning(),
    );
    if (!second) throw new Error("invoice");
    const clash = withTenant(t.db, ctx.tenant.id, (tx) =>
      tx.insert(payments).values({
        ...payment("pay-3"),
        invoiceId: second.id,
        provider: "fake",
        providerPaymentId: "fake_1",
      }),
    );
    await expect(clash).rejects.toSatisfy((e: unknown) =>
      isUniqueViolation(e, "payments_provider_payment_idx"),
    );
  });
});
