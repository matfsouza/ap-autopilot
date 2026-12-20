import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { suppliers, tenants } from "./schema/index.js";
import { InvalidTenantError, withTenant } from "./tenant.js";
import { createTestDatabase, type TestDatabase } from "./testing.js";
import { insertTenant, postgresMessage } from "./test/fixtures.js";

let t: TestDatabase;
let acme: Awaited<ReturnType<typeof insertTenant>>;
let globex: Awaited<ReturnType<typeof insertTenant>>;

beforeAll(async () => {
  t = await createTestDatabase();
  acme = await insertTenant(t.db, "Acme");
  globex = await insertTenant(t.db, "Globex");
  await withTenant(t.db, acme.tenant.id, (tx) =>
    tx
      .insert(suppliers)
      .values({ tenantId: acme.tenant.id, cnpj: "11222333000181", name: "Papelaria Acme" }),
  );
});

afterAll(() => t.drop());

describe("row-level security", () => {
  it("only shows rows of the tenant in scope", async () => {
    const seenByAcme = await withTenant(t.db, acme.tenant.id, (tx) => tx.select().from(suppliers));
    const seenByGlobex = await withTenant(t.db, globex.tenant.id, (tx) =>
      tx.select().from(suppliers),
    );
    expect(seenByAcme).toHaveLength(1);
    expect(seenByGlobex).toHaveLength(0);
  });

  it("hides other tenants even when queried by id", async () => {
    const rows = await withTenant(t.db, globex.tenant.id, (tx) =>
      tx.select().from(tenants).where(eq(tenants.id, acme.tenant.id)),
    );
    expect(rows).toEqual([]);
  });

  it("refuses to write a row for another tenant", async () => {
    const message = await postgresMessage(
      withTenant(t.db, globex.tenant.id, (tx) =>
        tx
          .insert(suppliers)
          .values({ tenantId: acme.tenant.id, cnpj: "11444777000161", name: "Intrusa" }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it("cannot move a row into another tenant with an update", async () => {
    const updated = await withTenant(t.db, globex.tenant.id, (tx) =>
      tx.update(suppliers).set({ tenantId: globex.tenant.id }).returning(),
    );
    expect(updated).toEqual([]);
  });

  it("sees nothing when no tenant is set on the ap_app role", async () => {
    const rows = await t.db.transaction(async (tx) => {
      await tx.execute("set local role ap_app");
      return tx.select().from(suppliers);
    });
    expect(rows).toEqual([]);
  });

  it("rejects a tenant id that is not a uuid before touching the database", async () => {
    await expect(withTenant(t.db, "' or 1=1 --", async () => 1)).rejects.toBeInstanceOf(
      InvalidTenantError,
    );
  });
});
