import {
  appendAudit,
  goodsReceiptItems,
  goodsReceipts,
  isUniqueViolation,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  withTenant,
  type Database,
  type Tx,
} from "@ap/db";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "../pagination.js";
import { conflict, notFound, unprocessable } from "../problem.js";
import { quantity, type Quantity } from "@ap/domain";
import { format, fromDb, lineTotal, parse, toDb } from "./lines.js";
import type { CreatePurchaseOrder, CreateReceipt, PurchaseOrder } from "./schemas.js";

async function received(tx: Tx, orderIds: string[]) {
  if (orderIds.length === 0) return new Map<string, Quantity>();
  const rows = await tx
    .select({
      orderId: goodsReceipts.purchaseOrderId,
      line: goodsReceiptItems.line,
      total: sql<string>`sum(${goodsReceiptItems.quantity})::text`,
    })
    .from(goodsReceiptItems)
    .innerJoin(goodsReceipts, eq(goodsReceipts.id, goodsReceiptItems.goodsReceiptId))
    .where(inArray(goodsReceipts.purchaseOrderId, orderIds))
    .groupBy(goodsReceipts.purchaseOrderId, goodsReceiptItems.line);
  return new Map<string, Quantity>(rows.map((r) => [`${r.orderId}:${r.line}`, parse(r.total)]));
}

async function hydrate(
  tx: Tx,
  orders: { order: typeof purchaseOrders.$inferSelect; supplier: typeof suppliers.$inferSelect }[],
): Promise<PurchaseOrder[]> {
  const ids = orders.map((o) => o.order.id);
  const items =
    ids.length === 0
      ? []
      : await tx
          .select()
          .from(purchaseOrderItems)
          .where(inArray(purchaseOrderItems.purchaseOrderId, ids))
          .orderBy(asc(purchaseOrderItems.line));
  const got = await received(tx, ids);
  return orders.map(({ order, supplier }) => {
    const progress = items
      .filter((item) => item.purchaseOrderId === order.id)
      .map((item) => ({
        item,
        ordered: fromDb(item.quantity),
        done: got.get(`${order.id}:${item.line}`) ?? parse("0"),
      }));
    const status: PurchaseOrder["status"] = progress.every((p) => p.done >= p.ordered)
      ? "received"
      : progress.some((p) => p.done > 0)
        ? "partially_received"
        : "open";
    return {
      id: order.id,
      number: order.number,
      supplier: { id: supplier.id, name: supplier.name, cnpj: supplier.cnpj },
      totalCentavos: order.totalCentavos,
      status,
      items: progress.map(({ item, ordered, done }) => ({
        line: item.line,
        code: item.code,
        description: item.description,
        quantity: format(ordered),
        receivedQuantity: format(done),
        unitPriceCentavos: item.unitPriceCentavos,
        totalCentavos: lineTotal(ordered, item.unitPriceCentavos),
      })),
      createdAt: order.createdAt.toISOString(),
    };
  });
}

const select = (tx: Tx) =>
  tx
    .select({
      order: purchaseOrders,
      supplier: suppliers,
      createdAtText: sql<string>`${purchaseOrders.createdAt}::text`,
    })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId));

export class PurchaseOrderService {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date,
  ) {}

  async list(
    tenantId: string,
    query: { supplierId?: string | undefined; cursor?: string | undefined; limit: number },
  ) {
    return withTenant(this.db, tenantId, async (tx) => {
      const where: SQL[] = [];
      if (query.supplierId) where.push(eq(purchaseOrders.supplierId, query.supplierId));
      if (query.cursor) {
        const c = decodeCursor(query.cursor);
        where.push(
          sql`(${purchaseOrders.createdAt}, ${purchaseOrders.id}) < (${c.at}::timestamptz, ${c.id}::uuid)`,
        );
      }
      const rows = await select(tx)
        .where(and(...where))
        .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: await hydrate(tx, page),
        nextCursor:
          rows.length > query.limit && last
            ? encodeCursor(last.createdAtText, last.order.id)
            : null,
      };
    });
  }

  async create(
    tenantId: string,
    userId: string,
    input: CreatePurchaseOrder,
  ): Promise<PurchaseOrder> {
    const lines = input.items.map((item, index) => {
      const qty = parse(item.quantity);
      if (qty === 0) throw unprocessable(`Line ${index + 1} has a zero quantity`);
      return { ...item, line: index + 1, qty, total: lineTotal(qty, item.unitPriceCentavos) };
    });
    const total = lines.reduce((sum, l) => sum + l.total, 0);
    if (!Number.isSafeInteger(total)) throw unprocessable("The order total is too large");
    try {
      return await withTenant(this.db, tenantId, async (tx) => {
        const [supplier] = await tx
          .select()
          .from(suppliers)
          .where(eq(suppliers.id, input.supplierId));
        if (!supplier) throw notFound("Supplier");
        const [order] = await tx
          .insert(purchaseOrders)
          .values({
            tenantId,
            supplierId: supplier.id,
            number: input.number,
            totalCentavos: total,
            createdBy: userId,
          })
          .returning();
        if (!order) throw new Error("purchase order insert returned nothing");
        await tx.insert(purchaseOrderItems).values(
          lines.map((l) => ({
            tenantId,
            purchaseOrderId: order.id,
            line: l.line,
            code: l.code,
            description: l.description,
            quantity: toDb(l.qty),
            unitPriceCentavos: l.unitPriceCentavos,
          })),
        );
        await appendAudit(tx, {
          tenantId,
          type: "purchase_order.created",
          actor: userId,
          occurredAt: this.now(),
          payload: {
            summary: `Pedido ${order.number} criado`,
            purchaseOrderId: order.id,
            totalCentavos: total,
          },
        });
        const [hydrated] = await hydrate(tx, [{ order, supplier }]);
        if (!hydrated) throw new Error("purchase order vanished");
        return hydrated;
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict("A purchase order with this number already exists");
      throw error;
    }
  }

  async receive(tenantId: string, userId: string, orderId: string, input: CreateReceipt) {
    return withTenant(this.db, tenantId, async (tx) => {
      const [order] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, orderId))
        .for("update");
      if (!order) throw notFound("Purchase order");
      const items = await tx
        .select()
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, order.id));
      const got = await received(tx, [order.id]);
      for (const entry of input.items) {
        const item = items.find((i) => i.line === entry.line);
        if (!item)
          throw unprocessable(`Line ${entry.line} is not on purchase order ${order.number}`);
        const ordered = fromDb(item.quantity);
        const after = quantity((got.get(`${order.id}:${entry.line}`) ?? 0) + parse(entry.quantity));
        if (after > ordered) {
          throw unprocessable(
            `Line ${entry.line} would be received ${format(after)} of ${format(ordered)} ordered`,
          );
        }
      }
      const receivedAt = input.receivedAt ? new Date(input.receivedAt) : this.now();
      const [receipt] = await tx
        .insert(goodsReceipts)
        .values({ tenantId, purchaseOrderId: order.id, receivedAt, createdBy: userId })
        .returning();
      if (!receipt) throw new Error("goods receipt insert returned nothing");
      await tx.insert(goodsReceiptItems).values(
        input.items.map((entry) => ({
          tenantId,
          goodsReceiptId: receipt.id,
          line: entry.line,
          quantity: toDb(parse(entry.quantity)),
        })),
      );
      await appendAudit(tx, {
        tenantId,
        type: "goods_receipt.recorded",
        actor: userId,
        occurredAt: this.now(),
        payload: {
          summary: `Recebimento do pedido ${order.number}`,
          purchaseOrderId: order.id,
          goodsReceiptId: receipt.id,
        },
      });
      return {
        id: receipt.id,
        purchaseOrderId: order.id,
        receivedAt: receipt.receivedAt.toISOString(),
        items: input.items.map((entry) => ({
          line: entry.line,
          quantity: format(parse(entry.quantity)),
        })),
      };
    });
  }
}
