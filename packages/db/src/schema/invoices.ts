import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { centavos, createdAt, id, quantity, timestamptz } from "./columns.js";
import {
  approvalAction,
  checkSeverity,
  fieldSource,
  invoiceDecision,
  invoiceSource,
  invoiceStatus,
} from "./enums.js";
import { purchaseOrders, suppliers } from "./purchasing.js";
import { users } from "./tenancy.js";

export const invoices = pgTable("invoices", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  dedupeKey: text("dedupe_key").notNull(),
  businessKey: text("business_key"),
  status: invoiceStatus("status").notNull().default("received"),
  source: invoiceSource("source").notNull(),
  supplierId: uuid("supplier_id").references(() => suppliers.id),
  supplierCnpj: text("supplier_cnpj").notNull().default(""),
  supplierName: text("supplier_name").notNull().default(""),
  number: text("number").notNull().default(""),
  series: text("series"),
  issueDate: date("issue_date"),
  dueDate: date("due_date"),
  totalCentavos: centavos("total_centavos").notNull().default(0),
  chaveAcesso: text("chave_acesso"),
  linhaDigitavel: text("linha_digitavel"),
  pixKey: text("pix_key"),
  beneficiaryCnpj: text("beneficiary_cnpj"),
  decision: invoiceDecision("decision"),
  purchaseOrderId: uuid("purchase_order_id").references(() => purchaseOrders.id),
  documentKey: text("document_key").notNull(),
  documentSha256: text("document_sha256").notNull(),
  documentMime: text("document_mime").notNull(),
  documentName: text("document_name").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  workflowId: text("workflow_id").notNull(),
  llmCostMicroUsd: bigint("llm_cost_micro_usd", { mode: "number" }).notNull().default(0),
  receivedAt: timestamptz("received_at").notNull().defaultNow(),
  validatedAt: timestamptz("validated_at"),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const invoiceFields = pgTable("invoice_fields", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  name: text("name").notNull(),
  value: jsonb("value").$type<unknown>(),
  confidence: real("confidence").notNull(),
  evidence: text("evidence"),
  source: fieldSource("source").notNull(),
});

export const invoiceItems = pgTable("invoice_items", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  line: integer("line").notNull(),
  code: text("code").notNull().default(""),
  description: text("description").notNull(),
  quantity: quantity("quantity").notNull(),
  unitPriceCentavos: centavos("unit_price_centavos").notNull(),
  totalCentavos: centavos("total_centavos").notNull(),
});

export const checkResults = pgTable("check_results", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  code: text("code").notNull(),
  passed: boolean("passed").notNull(),
  severity: checkSeverity("severity").notNull(),
  reason: text("reason").notNull(),
  createdAt: createdAt(),
});

export const approvals = pgTable("approvals", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  action: approvalAction("action").notNull(),
  comment: text("comment"),
  createdAt: createdAt(),
});

export const fieldCorrections = pgTable("field_corrections", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  field: text("field").notNull(),
  previousValue: jsonb("previous_value").$type<unknown>(),
  correctedValue: jsonb("corrected_value").$type<unknown>(),
  previousConfidence: real("previous_confidence"),
  correctedBy: uuid("corrected_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
});
