import { invoices, withTenant } from "@ap/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, createTenant, type Harness } from "../test/harness.js";

let h: Harness;

beforeAll(async () => {
  h = await createHarness({ streams: { maxStreamMs: 1_500, heartbeatMs: 400 } });
});

afterAll(() => h.close());

async function insertInvoice(tenantId: string, uploadedBy: string, key: string) {
  return withTenant(h.database.db, tenantId, async (tx) => {
    const [row] = await tx
      .insert(invoices)
      .values({
        tenantId,
        dedupeKey: key,
        source: "llm",
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "a.pdf",
        uploadedBy,
        workflowId: `wf-${key}`,
      })
      .returning({ id: invoices.id });
    if (!row) throw new Error("insert");
    return row.id;
  });
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("GET /events", () => {
  it("requires a session", async () => {
    const res = await h.app.inject({ method: "GET", url: "/api/v1/events" });
    expect(res.statusCode).toBe(401);
  });

  it("streams committed status changes for the caller's tenant only", async () => {
    const other = await createTenant(h.database, "Other");
    const request = await h.as(h.users.analyst);
    const stream = request({ method: "GET", url: "/api/v1/events" });
    await delay(300);

    const id = await insertInvoice(h.tenantId, h.users.analyst.id, "sse-1");
    await withTenant(h.database.db, h.tenantId, (tx) =>
      tx.update(invoices).set({ status: "extracted" }).where(eq(invoices.id, id)),
    );
    await insertInvoice(other.tenantId, other.users.analyst.id, "sse-other");
    await withTenant(h.database.db, h.tenantId, async (tx) => {
      await tx.update(invoices).set({ status: "needs_review" }).where(eq(invoices.id, id));
      tx.rollback();
    }).catch(() => undefined);

    const res = await stream;
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(res.headers["access-control-allow-origin"]).toBeDefined();
    expect(res.body).toContain(": ping");

    const events = res.body
      .split("\n\n")
      .filter((chunk) => chunk.startsWith("event: invoice.updated"))
      .map((chunk) => JSON.parse(chunk.split("data: ")[1] ?? "") as { id: string; status: string });
    expect(events.map((e) => [e.id, e.status])).toEqual([
      [id, "received"],
      [id, "extracted"],
    ]);
  });
});
