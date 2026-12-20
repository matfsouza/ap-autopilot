import { appendAudit, invoices, withTenant, type Tx } from "@ap/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../test/harness.js";

let h: Harness;
const NOW = new Date("2026-12-20T15:00:00Z");

beforeAll(async () => {
  h = await createHarness({ now: () => NOW });
});

afterAll(() => h.close());

let counter = 0;
async function invoiceWithPath(
  tx: Tx,
  receivedAt: string,
  steps: [status: string, at: string][],
  costMicroUsd = 0,
) {
  counter++;
  const final = steps.at(-1)?.[0] ?? "received";
  const [row] = await tx
    .insert(invoices)
    .values({
      tenantId: h.tenantId,
      dedupeKey: `m-${counter}`,
      status: final as "received",
      source: "llm",
      documentKey: "k",
      documentSha256: "0".repeat(64),
      documentMime: "application/pdf",
      documentName: "a.pdf",
      uploadedBy: h.users.analyst.id,
      workflowId: `wf-m-${counter}`,
      receivedAt: new Date(receivedAt),
      llmCostMicroUsd: costMicroUsd,
    })
    .returning({ id: invoices.id });
  if (!row) throw new Error("insert");
  let from = "received";
  for (const [to, at] of steps) {
    await appendAudit(tx, {
      tenantId: h.tenantId,
      invoiceId: row.id,
      type: "invoice.status_changed",
      actor: "workflow",
      occurredAt: new Date(at),
      payload: { from, to },
    });
    from = to;
  }
}

describe("GET /metrics/summary", () => {
  it("is all zeros for a tenant with no invoices", async () => {
    const request = await h.as(h.users.manager);
    const res = await request({ method: "GET", url: "/api/v1/metrics/summary" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      byStatus: {},
      autoApprovalRate: 0,
      medianProcessingSeconds: 0,
      fraudBlocked: 0,
      hoursSaved: 0,
      llmCostUsd: 0,
    });
    expect(res.json<{ last7Days: unknown[] }>().last7Days).toHaveLength(7);
  });

  it("derives rates and timings from the audit chain", async () => {
    await withTenant(h.database.db, h.tenantId, async (tx) => {
      await invoiceWithPath(
        tx,
        "2026-12-20T10:00:00Z",
        [
          ["extracted", "2026-12-20T10:00:20Z"],
          ["validated", "2026-12-20T10:00:40Z"],
          ["auto_approved", "2026-12-20T10:01:00Z"],
          ["scheduled", "2026-12-20T10:01:05Z"],
        ],
        12_500,
      );
      await invoiceWithPath(
        tx,
        "2026-12-19T12:00:00Z",
        [
          ["extracted", "2026-12-19T12:00:30Z"],
          ["validated", "2026-12-19T12:01:00Z"],
          ["pending_approval", "2026-12-19T12:01:10Z"],
          ["approved", "2026-12-19T12:05:00Z"],
        ],
        7_500,
      );
      await invoiceWithPath(tx, "2026-12-18T12:00:00Z", [
        ["extracted", "2026-12-18T12:00:10Z"],
        ["blocked", "2026-12-18T12:00:20Z"],
      ]);
      // 01:30 UTC on the 14th is still the 13th in São Paulo, outside the window.
      await invoiceWithPath(tx, "2026-12-14T01:30:00Z", []);
    });

    const request = await h.as(h.users.manager);
    const body = (await request({ method: "GET", url: "/api/v1/metrics/summary" })).json<{
      byStatus: Record<string, number>;
      last7Days: { date: string; received: number; approved: number; blocked: number }[];
    }>();

    expect(body).toMatchObject({
      byStatus: { scheduled: 1, approved: 1, blocked: 1, received: 1 },
      autoApprovalRate: 0.3333,
      medianProcessingSeconds: 180,
      fraudBlocked: 1,
      hoursSaved: 0.3,
      llmCostUsd: 0.02,
    });
    expect(body.last7Days.map((d) => d.date)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(body.last7Days.at(-1)).toEqual({
      date: "2026-12-20",
      received: 1,
      approved: 1,
      blocked: 0,
    });
    expect(body.last7Days[4]).toMatchObject({ date: "2026-12-18", received: 1, blocked: 1 });
    expect(body.last7Days[0]).toMatchObject({ received: 0 });
  });
});
