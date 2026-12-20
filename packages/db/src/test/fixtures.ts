import { sql } from "drizzle-orm";
import type { Database } from "../client.js";
import { tenants, users } from "../schema/index.js";
import { withSystem } from "../tenant.js";

export async function insertTenant(db: Database, name: string) {
  return withSystem(db, async (tx) => {
    const [tenant] = await tx.insert(tenants).values({ name }).returning();
    if (!tenant) throw new Error("tenant insert returned nothing");
    const [user] = await tx
      .insert(users)
      .values({
        tenantId: tenant.id,
        email: `${name.toLowerCase().replace(/\W+/g, "-")}-${tenant.id.slice(0, 8)}@test.dev`,
        name: `${name} analyst`,
        role: "analyst",
        passwordHash: "not-a-real-hash",
      })
      .returning();
    if (!user) throw new Error("user insert returned nothing");
    return { tenant, user };
  });
}

export async function currentRole(db: Database): Promise<string> {
  const rows = await db.execute<{ current_user: string }>(sql`select current_user`);
  return rows[0]?.current_user ?? "";
}

/** Drizzle wraps driver errors; tests care about what Postgres said. */
export async function postgresMessage(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    return cause instanceof Error ? cause.message : String(error);
  }
  throw new Error("expected the query to fail");
}
