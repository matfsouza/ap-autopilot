import { sql } from "drizzle-orm";
import type { Database, Tx } from "./client.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InvalidTenantError extends Error {
  constructor(value: string) {
    super(`tenant id must be a uuid, got "${value.slice(0, 40)}"`);
    this.name = "InvalidTenantError";
  }
}

/**
 * Runs `fn` in a transaction that can only see rows of `tenantId`.
 * The role switch matters: the connection user may own the tables, and
 * owners bypass RLS unless they act as ap_app.
 */
export async function withTenant<T>(
  db: Database,
  tenantId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  if (!UUID.test(tenantId)) throw new InvalidTenantError(tenantId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    await tx.execute(sql`set local role ap_app`);
    return fn(tx);
  });
}

/**
 * Cross-tenant access for the few places that need it before a tenant is
 * known: login, refresh-token rotation and migrations/seed. Keep it rare.
 */
export async function withSystem<T>(db: Database, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}
