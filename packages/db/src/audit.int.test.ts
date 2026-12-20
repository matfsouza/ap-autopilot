import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendAudit, loadChain, verifyTenantChain } from "./audit.js";
import { withTenant } from "./tenant.js";
import { createTestDatabase, type TestDatabase } from "./testing.js";
import { insertTenant } from "./test/fixtures.js";

let t: TestDatabase;
let tenantId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  tenantId = (await insertTenant(t.db, "Acme")).tenant.id;
});

afterAll(() => t.drop());

const verify = (expectedHead?: string) =>
  withTenant(t.db, tenantId, (tx) => verifyTenantChain(tx, tenantId, expectedHead));

describe("audit chain in Postgres", () => {
  it("stays linear when many transactions append at once", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        withTenant(t.db, tenantId, (tx) =>
          appendAudit(tx, {
            tenantId,
            type: "test.event",
            actor: "system",
            payload: { i },
            occurredAt: new Date(),
          }),
        ),
      ),
    );
    const events = await withTenant(t.db, tenantId, (tx) => loadChain(tx, tenantId));
    expect(events.map((e) => e.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(await verify()).toMatchObject({ valid: true, count: 20 });
  });

  it("notices the newest events were deleted when the head is kept elsewhere", async () => {
    const result = await verify();
    if (!result.valid) throw new Error("chain should be valid here");
    await t.sql.begin(async (tx) => {
      await tx`alter table audit_events disable trigger audit_events_no_update`;
      await tx`delete from audit_events where seq = 19`;
      await tx`alter table audit_events enable trigger audit_events_no_update`;
    });
    expect(await verify()).toMatchObject({ valid: true, count: 19 });
    expect(await verify(result.head)).toMatchObject({ valid: false, reason: "head_mismatch" });
  });

  it("catches a superuser who disables the trigger and edits history", async () => {
    await t.sql.begin(async (tx) => {
      await tx`alter table audit_events disable trigger audit_events_no_update`;
      await tx`update audit_events set payload = '{"i": 999}' where seq = 7`;
      await tx`alter table audit_events enable trigger audit_events_no_update`;
    });
    expect(await verify()).toEqual({ valid: false, brokenAt: 7, reason: "hash_mismatch" });
  });
});
