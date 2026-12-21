import { pgEnum } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["analyst", "manager", "director"]);

export const invoiceStatus = pgEnum("invoice_status", [
  "received",
  "extracted",
  "needs_review",
  "validated",
  "blocked",
  "auto_approved",
  "pending_approval",
  "approved",
  "rejected",
  "scheduled",
  "payment_failed",
  "paid",
  "reconciled",
]);

export const invoiceSource = pgEnum("invoice_source", ["nfe_xml", "llm"]);
export const fieldSource = pgEnum("field_source", ["xml", "llm", "human"]);
export const checkSeverity = pgEnum("check_severity", ["info", "review", "block"]);
export const invoiceDecision = pgEnum("invoice_decision", [
  "block",
  "needs_review",
  "auto_approve",
  "pending_approval",
]);
export const approvalAction = pgEnum("approval_action", ["approve", "reject"]);
export const paymentStatus = pgEnum("payment_status", [
  "scheduled",
  "processing",
  "paid",
  "failed",
]);
export const paymentMethod = pgEnum("payment_method", ["boleto", "pix", "ted"]);

export type UserRole = (typeof userRole.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatus.enumValues)[number];
export type InvoiceSource = (typeof invoiceSource.enumValues)[number];
export type FieldSource = (typeof fieldSource.enumValues)[number];
export type CheckSeverity = (typeof checkSeverity.enumValues)[number];
export type InvoiceDecision = (typeof invoiceDecision.enumValues)[number];
export type ApprovalAction = (typeof approvalAction.enumValues)[number];
export type PaymentStatus = (typeof paymentStatus.enumValues)[number];
export type PaymentMethod = (typeof paymentMethod.enumValues)[number];
