import { randomUUID } from "node:crypto";
import type { BlobStore } from "@ap/blobs";
import { invoices, tenants, users, withSystem, withTenant, type Database } from "@ap/db";
import { addDays, toLocalDate } from "@ap/domain";
import { eq, inArray } from "drizzle-orm";
import { ApprovalService } from "../src/approvals/service.js";
import { hashPassword } from "../src/auth/password.js";
import { InvoiceIntake } from "../src/invoices/intake.js";
import { PurchaseOrderService } from "../src/purchasing/orders.js";
import { SupplierService } from "../src/purchasing/suppliers.js";
import type { InvoiceWorkflowGateway } from "../src/workflows/gateway.js";
import type { SeedClock } from "./clock.js";
import { SUPPLIERS, TENANT_NAME, USERS, scaled, type SeedRole } from "./data.js";
import { nfeXml } from "./nfe.js";
import { scannedPdf } from "./pdf.js";
import type { InvoicePlan } from "./scenarios.js";

export interface SeedContext {
  db: Database;
  blobs: BlobStore;
  clock: SeedClock;
  tenantId: string;
  users: Record<SeedRole, string>;
  supplierIds: Map<string, string>;
}

export async function tenantExists(db: Database): Promise<boolean> {
  const rows = await withSystem(db, (tx) =>
    tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.name, TENANT_NAME)),
  );
  return rows.length > 0;
}

export async function createTenant(db: Database, password: string) {
  const passwordHash = await hashPassword(password);
  return withSystem(db, async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: TENANT_NAME,
        autoApproveLimitCentavos: 500_000,
        managerLimitCentavos: 5_000_000,
        directorLimitCentavos: 50_000_000,
      })
      .returning({ id: tenants.id });
    if (!tenant) throw new Error("tenant insert returned nothing");
    const ids = {} as Record<SeedRole, string>;
    for (const user of USERS) {
      const [row] = await tx
        .insert(users)
        .values({
          tenantId: tenant.id,
          email: user.email,
          name: user.name,
          role: user.role,
          approvalLimitCentavos: user.limit,
          passwordHash,
        })
        .returning({ id: users.id });
      if (!row) throw new Error("user insert returned nothing");
      ids[user.role] = row.id;
    }
    return { tenantId: tenant.id, users: ids };
  });
}

export async function createSuppliers(ctx: Omit<SeedContext, "supplierIds">) {
  const service = new SupplierService(ctx.db, ctx.clock.now);
  const ids = new Map<string, string>();
  for (const s of SUPPLIERS) {
    const created = await service.create(ctx.tenantId, ctx.users.analyst, {
      cnpj: s.cnpj,
      name: s.name,
      email: s.email,
      pixKey: s.pixKey,
      bankCode: s.bank.code,
      bankAgency: s.bank.agency,
      bankAccount: s.bank.account,
    });
    ids.set(s.key, created.id);
  }
  return ids;
}

const numbers = new Map<string, number>();
const nextNumber = (supplier: string) => {
  const n = (numbers.get(supplier) ?? 4_100) + 1;
  numbers.set(supplier, n);
  return n;
};

/** Sends one planned invoice through the same intake the upload endpoint uses. */
export async function submit(ctx: SeedContext, gateway: InvoiceWorkflowGateway, plan: InvoicePlan) {
  const supplier = SUPPLIERS.find((s) => s.key === plan.supplier);
  const supplierId = ctx.supplierIds.get(plan.supplier);
  if (!supplier || !supplierId) throw new Error(`unknown supplier ${plan.supplier}`);
  const items = scaled(supplier.catalog, plan.factor);
  const arrived = ctx.clock.now();
  const today = toLocalDate(arrived);

  if (plan.purchaseOrder === "matching") {
    const orders = new PurchaseOrderService(ctx.db, ctx.clock.now);
    const order = await orders.create(ctx.tenantId, ctx.users.manager, {
      supplierId,
      number: `PC-${today.replaceAll("-", "")}-${randomUUID().slice(0, 4).toUpperCase()}`,
      items: items.map((i) => ({
        code: i.code,
        description: i.description,
        quantity: String(i.quantity),
        unitPriceCentavos: i.unitCentavos,
      })),
    });
    await orders.receive(ctx.tenantId, ctx.users.analyst, order.id, {
      items: items.map((i, index) => ({ line: index + 1, quantity: String(i.quantity) })),
    });
  }

  const number = nextNumber(plan.supplier);
  const { xml } = nfeXml({
    issuerCnpj: supplier.cnpj,
    issuerName: supplier.name,
    number,
    issuedAt: `${today}T${new Date(arrived.getTime() - 3 * 3_600_000).toISOString().slice(11, 19)}-03:00`,
    dueDate: addDays(today, plan.dueInDays),
    items,
    ...(plan.tamper ? { tamperTotal: true } : {}),
  });
  const intake = new InvoiceIntake(ctx.db, ctx.blobs, gateway, ctx.clock.now);
  return intake.receive({
    tenantId: ctx.tenantId,
    userId: ctx.users.analyst,
    fileName: plan.scanned
      ? `boleto-${plan.supplier}-${number}.pdf`
      : `NFe-${supplier.cnpj}-${number}.xml`,
    data: plan.scanned ? scannedPdf(supplier.name, number) : Buffer.from(xml),
    via: plan.daysAgo % 2 === 0 ? "upload" : "email",
  });
}

export async function decide(
  ctx: SeedContext,
  gateway: InvoiceWorkflowGateway,
  invoiceId: string,
  plan: InvoicePlan,
) {
  if (!plan.decision) return;
  const approvals = new ApprovalService(ctx.db, gateway);
  await approvals.decide({
    tenantId: ctx.tenantId,
    userId: plan.decision.by === "bruno" ? ctx.users.manager : ctx.users.director,
    invoiceId,
    action: plan.decision.action,
    comment: plan.decision.comment,
  });
}

export async function statuses(ctx: SeedContext, ids: string[]) {
  const rows = await withTenant(ctx.db, ctx.tenantId, (tx) =>
    tx
      .select({ id: invoices.id, status: invoices.status })
      .from(invoices)
      .where(inArray(invoices.id, ids)),
  );
  return new Map(rows.map((r) => [r.id, r.status as string]));
}
