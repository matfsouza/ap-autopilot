import { advanceInvoice, checkResults, invoices, tenants, withTenant } from "@ap/db";
import { centavos, decide, runInvoiceChecks, statusPathFor, type Decision } from "@ap/domain";
import { ApplicationFailure } from "@temporalio/activity";
import { eq } from "drizzle-orm";
import { policyFor } from "../policy.js";
import type { InvoiceLifecycleInput } from "../shared.js";
import { buildCheckContext } from "./check-context.js";
import { SYSTEM_ACTOR, type ActivityDeps } from "./context.js";

const SUMMARY: Record<Decision, string> = {
  block: "Blocked by a fraud or integrity check",
  needs_review: "Needs a person to check the extracted fields",
  auto_approve: "All checks passed; auto-approved within policy",
  pending_approval: "Waiting for approval",
};

export async function validate(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
): Promise<Decision> {
  const now = deps.now();
  const [invoice] = await withTenant(deps.db, input.tenantId, (tx) =>
    tx.select().from(invoices).where(eq(invoices.id, input.invoiceId)),
  );
  if (!invoice)
    throw ApplicationFailure.nonRetryable(`invoice ${input.invoiceId} not found`, "NotFound");
  const document = invoice.source === "nfe_xml" ? await deps.blobs.get(invoice.documentKey) : null;

  return withTenant(deps.db, input.tenantId, async (tx) => {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, input.tenantId));
    if (!tenant) throw ApplicationFailure.nonRetryable("tenant not found", "NotFound");
    const ctx = await buildCheckContext(tx, invoice, document, tenant.matchToleranceBp, now);
    const checks = runInvoiceChecks(ctx);
    const decision = decide(checks, centavos(invoice.totalCentavos), policyFor(tenant));

    await tx.delete(checkResults).where(eq(checkResults.invoiceId, invoice.id));
    await tx.insert(checkResults).values(
      checks.map((c) => ({
        ...c,
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        createdAt: now,
      })),
    );
    await tx
      .update(invoices)
      .set({ decision, validatedAt: decision === "needs_review" ? null : now })
      .where(eq(invoices.id, invoice.id));

    const failed = checks.filter((c) => !c.passed).map((c) => c.code);
    await advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: invoice.id,
        actor: SYSTEM_ACTOR,
        at: now,
        summary: SUMMARY[decision],
        data: { decision, failedChecks: failed },
      },
      ["extracted", ...statusPathFor(decision)],
    );
    return decision;
  });
}

export async function reopenAfterCorrection(
  deps: ActivityDeps,
  input: InvoiceLifecycleInput,
  userId: string,
) {
  await withTenant(deps.db, input.tenantId, (tx) =>
    advanceInvoice(
      tx,
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        actor: `user:${userId}`,
        at: deps.now(),
        summary: "Fields corrected; checks run again",
      },
      ["extracted"],
    ),
  );
}
