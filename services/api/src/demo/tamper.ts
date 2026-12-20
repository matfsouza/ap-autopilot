import { auditEvents, withSystem, type Database, type Tx } from "@ap/db";
import { and, desc, eq, sql } from "drizzle-orm";

type Payload = Record<string, unknown>;

/** How far back from the head the edit lands, so the break is visibly mid-chain. */
const DEPTH = 25;

function edited(payload: Payload): Payload {
  const summary = typeof payload["summary"] === "string" ? payload["summary"] : "";
  const money = /R\$ ?[\d.]+,\d{2}/;
  const next = money.test(summary)
    ? summary.replace(money, "R$ 1,00")
    : `${summary || "evento"} (editado)`;
  return { ...payload, summary: next };
}

async function rawUpdate(tx: Tx, tenantId: string, seq: number, payload: Payload) {
  await tx.execute(sql`alter table audit_events disable trigger audit_events_no_update`);
  await tx
    .update(auditEvents)
    .set({ payload })
    .where(and(eq(auditEvents.tenantId, tenantId), eq(auditEvents.seq, seq)));
  await tx.execute(sql`alter table audit_events enable trigger audit_events_no_update`);
}

/**
 * Demo-only: edits one stored event the way someone with database access
 * could, so /audit/verify has something real to catch. Originals stay in
 * memory and restore never trusts the client's copy.
 */
export class AuditTamperer {
  readonly #originals = new Map<string, Payload>();

  constructor(private readonly db: Database) {}

  async tamper(tenantId: string): Promise<{ seq: number; original: string } | null> {
    return withSystem(this.db, async (tx) => {
      const recent = await tx
        .select({ seq: auditEvents.seq, payload: auditEvents.payload })
        .from(auditEvents)
        .where(eq(auditEvents.tenantId, tenantId))
        .orderBy(desc(auditEvents.seq))
        .limit(DEPTH);
      const target = recent.at(-1);
      if (!target) return null;
      const key = `${tenantId}:${target.seq}`;
      if (!this.#originals.has(key)) this.#originals.set(key, target.payload);
      await rawUpdate(tx, tenantId, target.seq, edited(target.payload));
      const summary = target.payload["summary"];
      return { seq: target.seq, original: typeof summary === "string" ? summary : "" };
    });
  }

  async restore(tenantId: string, seq: number): Promise<boolean> {
    const key = `${tenantId}:${seq}`;
    const original = this.#originals.get(key);
    if (!original) return false;
    await withSystem(this.db, (tx) => rawUpdate(tx, tenantId, seq, original));
    this.#originals.delete(key);
    return true;
  }
}
