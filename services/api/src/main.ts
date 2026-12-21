import { createDb } from "@ap/db";
import { sql } from "drizzle-orm";
import { buildApp } from "./app.js";
import { LocalBlobStore } from "@ap/blobs";
import { loadConfig } from "./config.js";
import { TemporalInvoiceGateway } from "@ap/workflows/client";
import { paymentProviderFor } from "@ap/workflows";

const config = loadConfig();
const db = createDb(config.databaseUrl, { applicationName: "ap-api" });

const workflows = await TemporalInvoiceGateway.connect(
  config.temporal.address,
  config.temporal.namespace,
  config.temporal.taskQueue,
);

const app = await buildApp({
  config,
  db,
  blobs: new LocalBlobStore(config.blobDir),
  workflows,
  payments: paymentProviderFor(config.payments),
  now: () => new Date(),
  readiness: [
    { name: "database", check: async () => void (await db.db.execute(sql`select 1`)) },
    { name: "temporal", check: () => workflows.ping() },
  ],
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "shutting down");
  await app.close();
  await db.close();
  await workflows.close();
  process.exit(0);
};
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ host: config.host, port: config.port });
