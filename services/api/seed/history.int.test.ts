import { MemoryBlobStore } from "@ap/blobs";
import { invoices, verifyTenantChain, withTenant } from "@ap/db";
import { createTestDatabase, type TestDatabase } from "@ap/db/testing";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SeedClock } from "./clock.js";
import { seedHistory } from "./history.js";
import { createSuppliers, createTenant, type SeedContext } from "./run.js";

let database: TestDatabase;
let ctx: SeedContext;
let expected: Map<string, string>;

beforeAll(async () => {
  database = await createTestDatabase();
  const { tenantId, users } = await createTenant(database.db, "seed-test-password");
  const clock = new SeedClock(new Date("2026-12-20T15:00:00Z"));
  clock.at(10, "08:00");
  const base = { db: database.db, blobs: new MemoryBlobStore(), clock, tenantId, users };
  ctx = { ...base, supplierIds: await createSuppliers(base) };
  expected = await seedHistory(ctx, pino({ enabled: false }), "http://localhost:3000");
}, 60_000);

afterAll(() => database.drop());

describe("seed history", () => {
  it("settles every planned invoice where the plan says", async () => {
    const rows = await withTenant(database.db, ctx.tenantId, (tx) =>
      tx.select({ id: invoices.id, status: invoices.status }).from(invoices),
    );
    expect(rows).toHaveLength(expected.size);
    for (const row of rows) expect(row.status).toBe(expected.get(row.id));
  });

  it("leaves an intact audit chain", async () => {
    const result = await withTenant(database.db, ctx.tenantId, (tx) =>
      verifyTenantChain(tx, ctx.tenantId),
    );
    expect(result.valid).toBe(true);
  });
});
