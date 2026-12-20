import { auditEvents, users, verifyTenantChain, type Tx } from "@ap/db";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { AuditEventView, AuditVerification } from "./schemas.js";

function summaryOf(type: string, payload: Record<string, unknown>): string {
  const summary = payload["summary"];
  return typeof summary === "string" ? summary : type;
}

function selectEvents(tx: Tx) {
  return (
    tx
      .select({
        seq: auditEvents.seq,
        at: auditEvents.occurredAt,
        actor: sql<string>`coalesce(${users.name}, ${auditEvents.actor})`,
        type: auditEvents.type,
        payload: auditEvents.payload,
        hash: auditEvents.hash,
        prevHash: auditEvents.prevHash,
      })
      .from(auditEvents)
      // Requests record the bare user id; workflow decisions record "user:<id>".
      .leftJoin(
        users,
        sql`${auditEvents.actor} in (${users.id}::text, 'user:' || ${users.id}::text)`,
      )
  );
}

type EventRow = Awaited<ReturnType<ReturnType<typeof selectEvents>["execute"]>>[number];

function toView({ payload, at, ...row }: EventRow): AuditEventView {
  return { ...row, at: at.toISOString(), summary: summaryOf(row.type, payload) };
}

export async function invoiceAuditTrail(tx: Tx, invoiceId: string): Promise<AuditEventView[]> {
  const rows = await selectEvents(tx)
    .where(eq(auditEvents.invoiceId, invoiceId))
    .orderBy(asc(auditEvents.seq));
  return rows.map(toView);
}

/** Newest first; RLS limits the rows to the caller's tenant. */
export async function recentAuditEvents(tx: Tx, limit: number): Promise<AuditEventView[]> {
  const rows = await selectEvents(tx).orderBy(desc(auditEvents.seq)).limit(limit);
  return rows.map(toView);
}

export async function verifyChain(
  tx: Tx,
  tenantId: string,
  expectedHead?: string,
): Promise<AuditVerification> {
  const result = await verifyTenantChain(tx, tenantId, expectedHead);
  if (result.valid) return { valid: true, checkedEvents: result.count, head: result.head };
  return {
    valid: false,
    checkedEvents: result.brokenAt,
    brokenAt: result.brokenAt,
    reason: result.reason,
  };
}
