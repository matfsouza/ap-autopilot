import { createHash } from "node:crypto";
import { blobKey, MemoryBlobStore } from "@ap/blobs";
import { invoices, tenants, users, withSystem, withTenant } from "@ap/db";
import type { TestDatabase } from "@ap/db/testing";
import type { ActivityDeps } from "../activities/context.js";
import type { Extraction } from "../activities/extraction.js";
import type { ExtractorClient } from "../activities/extractor-client.js";
import { ConsoleNotifier } from "../notifier/notifier.js";
import { FakePaymentProvider } from "../payments/fake.js";

export class FakeExtractor implements ExtractorClient {
  next: Extraction | Error = { fields: [], items: [], costMicroUsd: 0 };
  async extract(): Promise<Extraction> {
    if (this.next instanceof Error) throw this.next;
    return this.next;
  }
}

export async function seedTenant(db: TestDatabase) {
  return withSystem(db.db, async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: "Acme",
        autoApproveLimitCentavos: 500_000,
        managerLimitCentavos: 5_000_000,
        dualApprovalAboveCentavos: 20_000_000,
      })
      .returning();
    if (!tenant) throw new Error("tenant");
    const user = async (role: "analyst" | "manager" | "director", limit: number, suffix = "") => {
      const [u] = await tx
        .insert(users)
        .values({
          tenantId: tenant.id,
          email: `${role}${suffix}.${tenant.id.slice(0, 6)}@test.dev`,
          name: `${role}${suffix}`,
          role,
          approvalLimitCentavos: limit,
          passwordHash: "x",
        })
        .returning();
      if (!u) throw new Error("user");
      return u;
    };
    return {
      tenantId: tenant.id,
      analyst: await user("analyst", 0),
      manager: await user("manager", 5_000_000),
      director: await user("director", 100_000_000),
      director2: await user("director", 100_000_000, "2"),
    };
  });
}

export function makeDeps(db: TestDatabase, now = () => new Date("2026-12-20T12:00:00Z")) {
  const blobs = new MemoryBlobStore();
  const extractor = new FakeExtractor();
  const notifier = new ConsoleNotifier();
  const payments = new FakePaymentProvider({ now, webhookSecret: "test-webhook-secret" });
  const deps: ActivityDeps = {
    db: db.db,
    blobs,
    extractor,
    notifier,
    payments,
    now,
    webOrigin: "http://localhost:3000",
  };
  return { deps, blobs, extractor, notifier, payments };
}

export async function storeInvoice(
  deps: ActivityDeps,
  tenantId: string,
  uploadedBy: string,
  document: Buffer,
  source: "nfe_xml" | "llm",
) {
  const sha = createHash("sha256").update(document).digest("hex");
  await deps.blobs.put(blobKey(tenantId, sha), document);
  const [row] = await withTenant(deps.db, tenantId, (tx) =>
    tx
      .insert(invoices)
      .values({
        tenantId,
        dedupeKey: `sha256:${sha}`,
        source,
        documentKey: blobKey(tenantId, sha),
        documentSha256: sha,
        documentMime: source === "nfe_xml" ? "application/xml" : "application/pdf",
        documentName: "doc",
        uploadedBy,
        workflowId: `wf-${sha}`,
      })
      .returning({ id: invoices.id }),
  );
  if (!row) throw new Error("invoice");
  return { tenantId, invoiceId: row.id };
}
