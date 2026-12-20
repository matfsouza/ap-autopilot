export * from "./schema/index.js";
export { createDb, type Database, type DbHandle, type DbOptions, type Tx } from "./client.js";
export { InvalidTenantError, withSystem, withTenant } from "./tenant.js";
export { loadMigrations, migrate, MigrationDriftError, MIGRATIONS_DIR } from "./migrate.js";
export { isUniqueViolation } from "./errors.js";
export {
  appendAudit,
  canonicalJson,
  GENESIS_HASH,
  hashEvent,
  loadChain,
  verifyChain,
  type AuditInput,
  type ChainedEvent,
  type ChainVerification,
} from "./audit.js";
