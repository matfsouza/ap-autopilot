import { assertTransition, type JsonValue } from "@ap/domain";
import { eq } from "drizzle-orm";
import { appendAudit } from "./audit.js";
import type { Tx } from "./client.js";
import type { InvoiceStatus } from "./schema/enums.js";
import { invoices } from "./schema/index.js";

export class InvoiceNotFoundError extends Error {
  override name = "InvoiceNotFoundError";
  constructor(id: string) {
    super(`invoice ${id} not found`);
  }
}

export interface TransitionInput {
  tenantId: string;
  invoiceId: string;
  actor: string;
  at: Date;
  summary: string;
  data?: Record<string, JsonValue>;
}

/**
 * Walks the invoice through `path`, writing one audit event per step.
 * Steps already taken are skipped, so a retried activity does not fail or
 * write the history twice.
 */
export async function advanceInvoice(
  tx: Tx,
  input: TransitionInput,
  path: readonly InvoiceStatus[],
): Promise<InvoiceStatus> {
  const [row] = await tx
    .select({ status: invoices.status })
    .from(invoices)
    .where(eq(invoices.id, input.invoiceId))
    .for("update");
  if (!row) throw new InvoiceNotFoundError(input.invoiceId);

  let current = row.status;
  const done = path.lastIndexOf(current);
  for (const to of path.slice(done + 1)) {
    assertTransition(current, to);
    await tx
      .update(invoices)
      .set({ status: to, updatedAt: input.at })
      .where(eq(invoices.id, input.invoiceId));
    await appendAudit(tx, {
      tenantId: input.tenantId,
      invoiceId: input.invoiceId,
      type: "invoice.status_changed",
      actor: input.actor,
      occurredAt: input.at,
      payload: { from: current, to, summary: input.summary, ...input.data },
    });
    current = to;
  }
  return current;
}
