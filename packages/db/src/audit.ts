import { createHash } from "node:crypto";
import {
  appendAuditEvent,
  verifyAuditChain,
  type AuditChainResult,
  type AuditEvent,
  type JsonValue,
} from "@ap/domain";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "./client.js";
import { auditEvents } from "./schema/index.js";

export const sha256Hex = (input: string) => createHash("sha256").update(input).digest("hex");

export interface AuditInput {
  tenantId: string;
  invoiceId?: string | null;
  type: string;
  actor: string;
  payload?: Record<string, JsonValue>;
  occurredAt: Date;
}

type Row = typeof auditEvents.$inferSelect;

function toDomain(row: Row): AuditEvent {
  return {
    tenantId: row.tenantId,
    actor: row.actor,
    action: row.type,
    at: row.occurredAt.toISOString(),
    ...(row.invoiceId === null ? {} : { subjectId: row.invoiceId }),
    data: row.payload as JsonValue,
    seq: row.seq,
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

/**
 * Appends to the tenant's chain using the domain hashing rules. The advisory
 * lock serialises writers per tenant so two transactions cannot both claim
 * the same seq and prev hash.
 */
export async function appendAudit(tx: Tx, input: AuditInput): Promise<AuditEvent> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`audit:${input.tenantId}`}, 0))`,
  );
  const [last] = await tx
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.tenantId, input.tenantId))
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  const event = appendAuditEvent(
    last ? toDomain(last) : null,
    {
      tenantId: input.tenantId,
      actor: input.actor,
      action: input.type,
      at: input.occurredAt.toISOString(),
      ...(input.invoiceId ? { subjectId: input.invoiceId } : {}),
      data: input.payload ?? {},
    },
    sha256Hex,
  );
  await tx.insert(auditEvents).values({
    tenantId: event.tenantId,
    seq: event.seq,
    invoiceId: input.invoiceId ?? null,
    type: event.action,
    actor: event.actor,
    payload: input.payload ?? {},
    prevHash: event.prevHash,
    hash: event.hash,
    occurredAt: new Date(event.at),
  });
  return event;
}

export async function loadChain(tx: Tx, tenantId: string): Promise<AuditEvent[]> {
  const rows = await tx
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.tenantId, tenantId))
    .orderBy(asc(auditEvents.seq));
  return rows.map(toDomain);
}

export async function verifyTenantChain(
  tx: Tx,
  tenantId: string,
  expectedHead?: string,
): Promise<AuditChainResult> {
  const events = await loadChain(tx, tenantId);
  return verifyAuditChain(events, sha256Hex, expectedHead === undefined ? {} : { expectedHead });
}
