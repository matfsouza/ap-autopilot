import { LocalBlobStore } from "@ap/blobs";
import { createDb } from "@ap/db";
import { TemporalInvoiceGateway } from "@ap/workflows/client";
import pino from "pino";
import { z } from "zod";
import { SeedClock } from "./clock.js";
import { seedHistory } from "./history.js";
import {
  createSuppliers,
  createTenant,
  decide,
  statuses,
  submit,
  tenantExists,
  type SeedContext,
} from "./run.js";
import { LIVE, type InvoicePlan } from "./scenarios.js";

const env = z
  .object({
    DATABASE_URL: z.url(),
    BLOB_DIR: z.string().default(".data/blobs"),
    TEMPORAL_ADDRESS: z.string().default("localhost:7233"),
    TEMPORAL_NAMESPACE: z.string().default("default"),
    TEMPORAL_TASK_QUEUE: z.string().default("invoices"),
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    SEED_PASSWORD: z.string().min(8).default("demo-password-123"),
  })
  .parse(process.env);

const log = pino({ level: "info" });
const handle = createDb(env.DATABASE_URL, { applicationName: "ap-seed", max: 4 });
const db = handle.db;
const clock = new SeedClock(new Date());
const blobs = new LocalBlobStore(env.BLOB_DIR);

async function settle(ctx: SeedContext, expected: Map<string, string>, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  let current = await statuses(ctx, [...expected.keys()]);
  while (Date.now() < deadline && [...expected].some(([id, want]) => current.get(id) !== want)) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    current = await statuses(ctx, [...expected.keys()]);
  }
  return current;
}

async function connectTemporal(): Promise<TemporalInvoiceGateway | null> {
  try {
    const gateway = await TemporalInvoiceGateway.connect(
      env.TEMPORAL_ADDRESS,
      env.TEMPORAL_NAMESPACE,
      env.TEMPORAL_TASK_QUEUE,
    );
    await gateway.ping();
    return gateway;
  } catch {
    log.warn(
      "Temporal is not reachable; skipping today's invoices (start infra and the worker, then seed a fresh database)",
    );
    return null;
  }
}

async function main() {
  if (await tenantExists(db)) {
    log.warn(
      "the demo tenant already exists; drop the database (npm run dev:infra:reset) to seed again",
    );
    return;
  }
  const { tenantId, users } = await createTenant(db, env.SEED_PASSWORD);
  clock.at(10, "08:00");
  const base = { db, blobs, clock, tenantId, users };
  const ctx: SeedContext = { ...base, supplierIds: await createSuppliers(base) };
  log.info({ tenantId }, "tenant, users and suppliers created");

  const expected = await seedHistory(ctx, log, env.WEB_ORIGIN);
  clock.backToNow();

  const temporal = await connectTemporal();

  if (temporal) {
    const live: { id: string; plan: InvoicePlan }[] = [];
    for (const plan of LIVE) {
      const { id } = await submit(ctx, temporal, plan);
      live.push({ id, plan });
      expected.set(id, plan.decision ? "pending_approval" : plan.expect);
    }
    log.info("today's invoices sent to the worker; waiting for them to settle");
    await settle(ctx, expected, 90_000);
    for (const { id, plan } of live) {
      if (!plan.decision) continue;
      await decide(ctx, temporal, id, plan);
      expected.set(id, plan.expect);
    }
    await temporal.close();
  }

  const final = await settle(ctx, expected, 60_000);
  const wrong = [...expected].filter(([id, want]) => final.get(id) !== want);
  const counts: Record<string, number> = {};
  for (const status of final.values()) counts[status] = (counts[status] ?? 0) + 1;
  log.info({ invoices: final.size, byStatus: counts }, "seed finished");
  if (wrong.length > 0) {
    for (const [id, want] of wrong)
      log.error({ id, want, got: final.get(id) }, "invoice did not settle as planned");
    process.exitCode = 1;
  }
}

try {
  await main();
} finally {
  await handle.close();
}
