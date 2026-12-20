# ADR 0008 — Drizzle for queries, Postgres row-level security for tenancy

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Every table except the migration ledger holds data for one tenant. A single missing `where tenant_id = ?` in any of the API routes or worker activities would show one company's invoices to another. Code review catches most of these, but this is the kind of bug that only has to slip through once.

We also want typed queries without hiding SQL. Several things here are plain Postgres features that an ORM tends to get in the way of: a `NOTIFY` trigger, an append-only audit table guarded by a trigger, `for update` row locks on purchase orders, `on conflict do nothing` for idempotent imports.

## Options considered

1. **Prisma.** Good types, but its own schema language, a query engine binary, and awkward access to transactions with session settings, which RLS needs.
2. **Kysely or raw SQL with postgres.js.** Close to SQL, but schema types have to be generated or written twice.
3. **Drizzle.** Schema in TypeScript, queries that read like SQL, an escape hatch (`sql\`\``) that still parameterizes, and transactions that run on one connection so `set local` works.

For tenancy, the alternatives were a tenant filter in a repository layer (still relies on every query going through it) or one schema per tenant (heavy migrations, no shared indexes).

## Decision

Drizzle 0.45 on postgres.js. Migrations are plain SQL files in `packages/db/migrations`, applied in order by a small runner that stores a checksum and refuses a file that changed after it was applied. Drizzle's schema mirrors them for types; it does not generate migrations.

Every tenant table has RLS enabled **and forced**, with a policy comparing `tenant_id` to `app_tenant_id()`, which reads the `app.tenant_id` setting. Tenant code runs through `withTenant(db, tenantId, fn)`:

```ts
await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
await tx.execute(sql`set local role ap_app`);
```

Both are transaction-scoped, so a pooled connection never carries one tenant's settings into the next request. `ap_app` is a `nologin` role with only the grants the app needs; the connection user owns the tables, and owners skip RLS unless they switch role, which is why the switch is there.

`withSystem` runs without the role switch. It is used for login (the tenant is not known until the user is found), refresh-token rotation, the seed and offline jobs such as `export:evals`. Each use is a deliberate exception and is easy to grep for.

## Consequences

- A query that forgets the tenant filter returns nothing instead of leaking rows. `rls.int.test.ts` covers reads by id, writes and updates into another tenant, and a session with no tenant set.
- Inserts still have to set `tenant_id`; the `with check` clause turns a wrong value into an error instead of a silent cross-tenant write.
- Two extra statements per transaction, one round trip each.
- Postgres-only. Moving to another database would mean rebuilding tenancy in application code.
- Migrations are hand-written SQL. That is more typing than generated migrations, but every change is reviewable as the exact statement that will run.
