import { createDb } from "@ap/db";
import { sql } from "drizzle-orm";
import { buildApp } from "./app.js";
import { LocalBlobStore } from "./blobs/local.js";
import { loadConfig } from "./config.js";
import { RecordingWorkflowGateway } from "./workflows/gateway.js";

const config = loadConfig();
const db = createDb(config.databaseUrl, { applicationName: "ap-api" });

const app = await buildApp({
  config,
  db,
  blobs: new LocalBlobStore(config.blobDir),
  workflows: new RecordingWorkflowGateway(),
  now: () => new Date(),
  readiness: [{ name: "database", check: async () => void (await db.db.execute(sql`select 1`)) }],
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "shutting down");
  await app.close();
  await db.close();
  process.exit(0);
};
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ host: config.host, port: config.port });
