import { auditEvents, users, verifyTenantChain, type Tx } from "@ap/db";
import { asc, eq, sql } from "drizzle-orm";
import type { AuditEventView, AuditVerification } from "./schemas.js";

function summaryOf(type: string, payload: Record<string, unknown>): string {
  const summary = payload["summary"];
  return typeof summary === "string" ? summary : type;
}

export async function invoiceAuditTrail(tx: Tx, invoiceId: string): Promise<AuditEventView[]> {
  const rows = await tx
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
    .leftJoin(users, sql`${users.id}::text = ${auditEvents.actor}`)
    .where(eq(auditEvents.invoiceId, invoiceId))
    .orderBy(asc(auditEvents.seq));
  return rows.map(({ payload, at, ...row }) => ({
    ...row,
    at: at.toISOString(),
    summary: summaryOf(row.type, payload),
  }));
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
