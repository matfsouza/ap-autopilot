import { createHash } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "./client.js";
import { auditEvents } from "./schema/index.js";

export const GENESIS_HASH = "0".repeat(64);

export interface AuditInput {
  tenantId: string;
  invoiceId?: string | null;
  type: string;
  actor: string;
  payload?: Record<string, unknown>;
  occurredAt: Date;
}

export interface ChainedEvent {
  tenantId: string;
  seq: number;
  invoiceId: string | null;
  type: string;
  actor: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
  prevHash: string;
  hash: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function hashEvent(
  prevHash: string,
  event: Omit<ChainedEvent, "prevHash" | "hash">,
): string {
  const body = canonicalJson({
    tenantId: event.tenantId,
    seq: event.seq,
    invoiceId: event.invoiceId,
    type: event.type,
    actor: event.actor,
    payload: event.payload,
    occurredAt: event.occurredAt.toISOString(),
  });
  return createHash("sha256")
    .update(prevHash + body)
    .digest("hex");
}

/**
 * Appends to the tenant's chain. The advisory lock serialises writers per
 * tenant so two transactions cannot both claim the same seq and prev hash.
 */
export async function appendAudit(tx: Tx, input: AuditInput): Promise<ChainedEvent> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`audit:${input.tenantId}`}, 0))`,
  );
  const [last] = await tx
    .select({ seq: auditEvents.seq, hash: auditEvents.hash })
    .from(auditEvents)
    .where(eq(auditEvents.tenantId, input.tenantId))
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  const base = {
    tenantId: input.tenantId,
    seq: (last?.seq ?? 0) + 1,
    invoiceId: input.invoiceId ?? null,
    type: input.type,
    actor: input.actor,
    payload: input.payload ?? {},
    // Postgres keeps microseconds, JS only millis; truncate so the hash survives a round trip.
    occurredAt: new Date(Math.floor(input.occurredAt.getTime())),
  };
  const prevHash = last?.hash ?? GENESIS_HASH;
  const event = { ...base, prevHash, hash: hashEvent(prevHash, base) };
  await tx.insert(auditEvents).values(event);
  return event;
}

export interface ChainVerification {
  valid: boolean;
  checkedEvents: number;
  brokenAt?: number;
}

export function verifyChain(events: readonly ChainedEvent[]): ChainVerification {
  let prev = GENESIS_HASH;
  for (const [i, event] of events.entries()) {
    const { prevHash, hash, ...rest } = event;
    if (event.seq !== i + 1 || prevHash !== prev || hashEvent(prev, rest) !== hash) {
      return { valid: false, checkedEvents: i, brokenAt: event.seq };
    }
    prev = hash;
  }
  return { valid: true, checkedEvents: events.length };
}

export async function loadChain(tx: Tx, tenantId: string): Promise<ChainedEvent[]> {
  const rows = await tx
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.tenantId, tenantId))
    .orderBy(asc(auditEvents.seq));
  return rows.map((r) => ({
    tenantId: r.tenantId,
    seq: r.seq,
    invoiceId: r.invoiceId,
    type: r.type,
    actor: r.actor,
    payload: r.payload,
    occurredAt: r.occurredAt,
    prevHash: r.prevHash,
    hash: r.hash,
  }));
}
