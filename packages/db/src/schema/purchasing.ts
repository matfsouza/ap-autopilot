import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { centavos, createdAt, id, quantity, timestamptz } from "./columns.js";
import { users } from "./tenancy.js";

export const suppliers = pgTable("suppliers", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  cnpj: text("cnpj").notNull(),
  name: text("name").notNull(),
  email: text("email"),
  pixKey: text("pix_key"),
  bankCode: text("bank_code"),
  bankAgency: text("bank_agency"),
  bankAccount: text("bank_account"),
  bankDetailsChangedAt: timestamptz("bank_details_changed_at"),
  bankDetailsChangedBy: uuid("bank_details_changed_by").references(() => users.id),
  createdAt: createdAt(),
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  supplierId: uuid("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  number: text("number").notNull(),
  totalCentavos: centavos("total_centavos").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const purchaseOrderItems = pgTable("purchase_order_items", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id")
    .notNull()
    .references(() => purchaseOrders.id),
  line: integer("line").notNull(),
  code: text("code").notNull().default(""),
  description: text("description").notNull(),
  quantity: quantity("quantity").notNull(),
  unitPriceCentavos: centavos("unit_price_centavos").notNull(),
});

export const goodsReceipts = pgTable("goods_receipts", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id")
    .notNull()
    .references(() => purchaseOrders.id),
  receivedAt: timestamptz("received_at").notNull().defaultNow(),
  createdBy: uuid("created_by").references(() => users.id),
});

export const goodsReceiptItems = pgTable("goods_receipt_items", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  goodsReceiptId: uuid("goods_receipt_id")
    .notNull()
    .references(() => goodsReceipts.id),
  line: integer("line").notNull(),
  quantity: quantity("quantity").notNull(),
});
