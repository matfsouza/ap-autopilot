import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendAudit, loadChain, verifyChain } from "./audit.js";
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
    expect(events.map((e) => e.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(verifyChain(events)).toEqual({ valid: true, checkedEvents: 20 });
  });

  it("catches a superuser who disables the trigger and edits history", async () => {
    await t.sql.begin(async (tx) => {
      await tx`alter table audit_events disable trigger audit_events_no_update`;
      await tx`update audit_events set payload = '{"i": 999}' where seq = 7`;
      await tx`alter table audit_events enable trigger audit_events_no_update`;
    });
    const events = await withTenant(t.db, tenantId, (tx) => loadChain(tx, tenantId));
    expect(verifyChain(events)).toEqual({ valid: false, checkedEvents: 6, brokenAt: 7 });
  });
});
