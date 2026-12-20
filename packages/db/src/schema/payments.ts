import { bigint, date, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { centavos, createdAt, id, json, timestamptz } from "./columns.js";
import { paymentStatus } from "./enums.js";
import { invoices } from "./invoices.js";
import { users } from "./tenancy.js";

export const payments = pgTable("payments", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .unique()
    .references(() => invoices.id),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  amountCentavos: centavos("amount_centavos").notNull(),
  scheduledFor: date("scheduled_for").notNull(),
  status: paymentStatus("status").notNull().default("scheduled"),
  paidAt: timestamptz("paid_at"),
  createdAt: createdAt(),
});

export const bankStatements = pgTable("bank_statements", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  fileName: text("file_name").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  matchedCount: integer("matched_count").notNull().default(0),
  unmatchedCount: integer("unmatched_count").notNull().default(0),
  ambiguousCount: integer("ambiguous_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  createdAt: createdAt(),
});

export const bankTransactions = pgTable("bank_transactions", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  bankStatementId: uuid("bank_statement_id")
    .notNull()
    .references(() => bankStatements.id),
  fitId: text("fit_id").notNull(),
  postedAt: date("posted_at").notNull(),
  amountCentavos: centavos("amount_centavos").notNull(),
  memo: text("memo").notNull().default(""),
});

export const reconciliations = pgTable("reconciliations", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  paymentId: uuid("payment_id")
    .notNull()
    .unique()
    .references(() => payments.id),
  bankTransactionId: uuid("bank_transaction_id")
    .notNull()
    .unique()
    .references(() => bankTransactions.id),
  createdAt: createdAt(),
});

export const auditEvents = pgTable("audit_events", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  seq: bigint("seq", { mode: "number" }).notNull(),
  invoiceId: uuid("invoice_id").references(() => invoices.id),
  type: text("type").notNull(),
  actor: text("actor").notNull(),
  payload: json<Record<string, unknown>>("payload").notNull(),
  prevHash: text("prev_hash").notNull(),
  hash: text("hash").notNull(),
  occurredAt: timestamptz("occurred_at").notNull(),
});
