import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { centavos, createdAt, id, timestamptz } from "./columns.js";
import { userRole } from "./enums.js";

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  autoApproveLimitCentavos: centavos("auto_approve_limit_centavos").notNull().default(0),
  matchToleranceBp: integer("match_tolerance_bp").notNull().default(200),
  managerLimitCentavos: centavos("manager_limit_centavos").notNull().default(5_000_000),
  directorLimitCentavos: centavos("director_limit_centavos"),
  dualApprovalAboveCentavos: centavos("dual_approval_above_centavos"),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: userRole("role").notNull(),
  approvalLimitCentavos: centavos("approval_limit_centavos").notNull().default(0),
  passwordHash: text("password_hash").notNull(),
  slackUserId: text("slack_user_id"),
  createdAt: createdAt(),
});

export const refreshTokens = pgTable("refresh_tokens", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamptz("expires_at").notNull(),
  revokedAt: timestamptz("revoked_at"),
  createdAt: createdAt(),
});
