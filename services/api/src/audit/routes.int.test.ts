import { appendAudit, invoices, withTenant } from "@ap/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, createTenant, type Harness } from "../test/harness.js";

let h: Harness;
let invoiceId: string;

beforeAll(async () => {
  h = await createHarness();
  invoiceId = await withTenant(h.database.db, h.tenantId, async (tx) => {
    const [row] = await tx
      .insert(invoices)
      .values({
        tenantId: h.tenantId,
        dedupeKey: "k-audit",
        status: "received",
        source: "llm",
        documentKey: "k",
        documentSha256: "0".repeat(64),
        documentMime: "application/pdf",
        documentName: "a.pdf",
        uploadedBy: h.users.analyst.id,
        workflowId: "wf-audit",
      })
      .returning({ id: invoices.id });
    if (!row) throw new Error("insert");
    const base = { tenantId: h.tenantId, occurredAt: new Date("2026-12-20T12:00:00Z") };
    await appendAudit(tx, { ...base, type: "user.login", actor: h.users.analyst.id });
    await appendAudit(tx, {
      ...base,
      invoiceId: row.id,
      type: "invoice.received",
      actor: `user:${h.users.analyst.id}`,
      payload: { summary: "Recebida por upload" },
    });
    await appendAudit(tx, {
      ...base,
      invoiceId: row.id,
      type: "invoice.status_changed",
      actor: "workflow",
      payload: { from: "received", to: "extracted" },
    });
    return row.id;
  });
});

afterAll(() => h.close());

describe("GET /invoices/:id/audit", () => {
  it("returns only that invoice's events, in chain order, with names for people", async () => {
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: `/api/v1/invoices/${invoiceId}/audit` });
    expect(res.statusCode).toBe(200);
    const events = res.json<{ seq: number; actor: string; summary: string; prevHash: string }[]>();
    expect(events.map((e) => e.seq)).toEqual([1, 2]);
    expect(events[0]).toMatchObject({
      actor: "analyst Acme",
      summary: "Recebida por upload",
    });
    expect(events[1]).toMatchObject({ actor: "workflow", summary: "invoice.status_changed" });
  });

  it("does not reveal invoices from another tenant", async () => {
    const other = await createTenant(h.database, "Other");
    const request = await h.as(other.users.analyst);
    const res = await request({ method: "GET", url: `/api/v1/invoices/${invoiceId}/audit` });
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /audit/verify", () => {
  it("reports a valid chain with its head", async () => {
    const request = await h.as(h.users.director);
    const res = await request({ method: "GET", url: "/api/v1/audit/verify" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ valid: true, checkedEvents: 3 });
    const { head } = res.json<{ head: string }>();
    const again = await request({
      method: "GET",
      url: `/api/v1/audit/verify?expectedHead=${head}`,
    });
    expect(again.json()).toMatchObject({ valid: true });
  });

  it("flags a head that does not match the stored one", async () => {
    const request = await h.as(h.users.director);
    const res = await request({
      method: "GET",
      url: `/api/v1/audit/verify?expectedHead=${"a".repeat(64)}`,
    });
    expect(res.json()).toMatchObject({ valid: false, reason: "head_mismatch" });
  });

  it("points at the first edited event after someone bypasses the trigger", async () => {
    await h.database.sql.begin(async (tx) => {
      await tx`alter table audit_events disable trigger audit_events_no_update`;
      await tx`update audit_events set payload = '{"summary": "nada aconteceu"}' where tenant_id = ${h.tenantId} and seq = 1`;
      await tx`alter table audit_events enable trigger audit_events_no_update`;
    });
    const request = await h.as(h.users.director);
    const res = await request({ method: "GET", url: "/api/v1/audit/verify" });
    expect(res.json()).toEqual({
      valid: false,
      checkedEvents: 1,
      brokenAt: 1,
      reason: "hash_mismatch",
    });
  });

  it("rejects a malformed head", async () => {
    const request = await h.as(h.users.director);
    const res = await request({ method: "GET", url: "/api/v1/audit/verify?expectedHead=xyz" });
    expect(res.statusCode).toBe(400);
  });
});

describe("GET /audit/events", () => {
  it("lists the newest events first and honours the limit", async () => {
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: "/api/v1/audit/events?limit=2" });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ seq: number }[]>().map((e) => e.seq)).toEqual([2, 1]);
  });

  it("names people whether the actor is a bare id or a user: reference", async () => {
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: "/api/v1/audit/events?limit=3" });
    const actors = res.json<{ type: string; actor: string }[]>().map((e) => [e.type, e.actor]);
    expect(actors).toEqual([
      ["invoice.status_changed", "workflow"],
      ["invoice.received", "analyst Acme"],
      ["user.login", "analyst Acme"],
    ]);
  });

  it("caps the limit", async () => {
    const request = await h.as(h.users.analyst);
    const res = await request({ method: "GET", url: "/api/v1/audit/events?limit=5000" });
    expect(res.statusCode).toBe(400);
  });
});
