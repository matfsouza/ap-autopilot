import { InvalidTransitionError } from "@ap/domain";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadChain } from "./audit.js";
import { invoices } from "./schema/index.js";
import { withTenant } from "./tenant.js";
import { createTestDatabase, type TestDatabase } from "./testing.js";
import { advanceInvoice } from "./transitions.js";
import { insertTenant } from "./test/fixtures.js";

let t: TestDatabase;
let tenantId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  tenantId = (await insertTenant(t.db, "Acme")).tenant.id;
});

afterAll(() => t.drop());

async function newInvoice(key: string): Promise<string> {
  const [row] = await withTenant(t.db, tenantId, (tx) =>
    tx
      .insert(invoices)
      .values({
        tenantId,
        dedupeKey: key,
        source: "llm",
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "a.pdf",
        workflowId: key,
      })
      .returning({ id: invoices.id }),
  );
  if (!row) throw new Error("insert failed");
  return row.id;
}

const step = (invoiceId: string) => ({
  tenantId,
  invoiceId,
  actor: "system",
  at: new Date(),
  summary: "test",
});

describe("advanceInvoice", () => {
  it("writes one audit event per status change", async () => {
    const id = await newInvoice("a");
    await withTenant(t.db, tenantId, (tx) =>
      advanceInvoice(tx, step(id), ["extracted", "validated", "auto_approved"]),
    );
    const chain = await withTenant(t.db, tenantId, (tx) => loadChain(tx, tenantId));
    const mine = chain.filter((e) => e.subjectId === id).map((e) => e.data);
    expect(mine).toMatchObject([
      { from: "received", to: "extracted" },
      { from: "extracted", to: "validated" },
      { from: "validated", to: "auto_approved" },
    ]);
  });

  it("is a no-op when retried after it already succeeded", async () => {
    const id = await newInvoice("b");
    const path = ["extracted", "validated", "pending_approval"] as const;
    await withTenant(t.db, tenantId, (tx) => advanceInvoice(tx, step(id), path));
    const before = (await withTenant(t.db, tenantId, (tx) => loadChain(tx, tenantId))).length;
    await withTenant(t.db, tenantId, (tx) => advanceInvoice(tx, step(id), path));
    const after = (await withTenant(t.db, tenantId, (tx) => loadChain(tx, tenantId))).length;
    expect(after).toBe(before);
  });

  it("refuses a jump the state machine does not allow and leaves the row alone", async () => {
    const id = await newInvoice("c");
    await expect(
      withTenant(t.db, tenantId, (tx) => advanceInvoice(tx, step(id), ["paid"])),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
    const [row] = await withTenant(t.db, tenantId, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, id)),
    );
    expect(row?.status).toBe("received");
  });
});
