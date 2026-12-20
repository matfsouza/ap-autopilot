export * from "./schema/index.js";
export { createDb, type Database, type DbHandle, type DbOptions, type Tx } from "./client.js";
export { InvalidTenantError, withSystem, withTenant } from "./tenant.js";
export { loadMigrations, migrate, MigrationDriftError, MIGRATIONS_DIR } from "./migrate.js";
export { isUniqueViolation } from "./errors.js";
export { appendAudit, loadChain, sha256Hex, verifyTenantChain, type AuditInput } from "./audit.js";
export { advanceInvoice, InvoiceNotFoundError, type TransitionInput } from "./transitions.js";
