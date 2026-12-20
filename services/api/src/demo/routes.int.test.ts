import { appendAudit, withTenant } from "@ap/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../test/deps.js";
import { createHarness, type Harness } from "../test/harness.js";

let h: Harness;

beforeAll(async () => {
  h = await createHarness({ config: testConfig({ DEMO_MODE: "true" }) });
  await withTenant(h.database.db, h.tenantId, async (tx) => {
    for (let i = 0; i < 30; i++) {
      await appendAudit(tx, {
        tenantId: h.tenantId,
        type: "invoice.received",
        actor: "workflow",
        occurredAt: new Date("2026-12-20T12:00:00Z"),
        payload: { summary: `NF ${i} de R$ 1.150,00` },
      });
    }
  });
});

afterAll(() => h.close());

describe("demo tamper and restore", () => {
  it("breaks the chain where it edited and heals it on restore", async () => {
    const request = await h.as(h.users.director);
    const tampered = await request({ method: "POST", url: "/api/v1/demo/tamper" });
    expect(tampered.statusCode).toBe(200);
    const { seq, original } = tampered.json<{ seq: number; original: string }>();
    expect(seq).toBe(5);
    expect(original).toBe("NF 5 de R$ 1.150,00");

    const broken = await request({ method: "GET", url: "/api/v1/audit/verify" });
    expect(broken.json()).toMatchObject({ valid: false, brokenAt: 5, reason: "hash_mismatch" });

    const restored = await request({
      method: "POST",
      url: "/api/v1/demo/restore",
      payload: { seq, original: "whatever the client says" },
    });
    expect(restored.statusCode).toBe(204);
    const healed = await request({ method: "GET", url: "/api/v1/audit/verify" });
    expect(healed.json()).toMatchObject({ valid: true, checkedEvents: 30 });
  });

  it("refuses to restore an event it never edited", async () => {
    const request = await h.as(h.users.director);
    const res = await request({ method: "POST", url: "/api/v1/demo/restore", payload: { seq: 3 } });
    expect(res.statusCode).toBe(404);
  });
});

describe("without DEMO_MODE", () => {
  it("does not register the demo routes", async () => {
    const plain = await createHarness();
    try {
      const request = await plain.as(plain.users.director);
      const res = await request({ method: "POST", url: "/api/v1/demo/tamper" });
      expect(res.statusCode).toBe(404);
    } finally {
      await plain.close();
    }
  });
});
