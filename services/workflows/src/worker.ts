import { fileURLToPath } from "node:url";
import { LocalBlobStore } from "@ap/blobs";
import { createDb } from "@ap/db";
import { NativeConnection, Worker } from "@temporalio/worker";
import { pino } from "pino";
import { createActivities } from "./activities/index.js";
import { HttpExtractorClient } from "./activities/extractor-client.js";
import { WorkerConfigSchema } from "./config.js";
import { notifierFor } from "./notifier/index.js";
import { paymentProviderFor } from "./payments/factory.js";

const config = WorkerConfigSchema.parse(process.env);
const log = pino({ level: config.LOG_LEVEL, redact: ["*.email", "*.name", "*.cpf"] });
const db = createDb(config.DATABASE_URL, { applicationName: "ap-worker" });

const ext = import.meta.url.endsWith(".ts") ? "ts" : "js";
const connection = await NativeConnection.connect({ address: config.TEMPORAL_ADDRESS });
const worker = await Worker.create({
  connection,
  namespace: config.TEMPORAL_NAMESPACE,
  taskQueue: config.TEMPORAL_TASK_QUEUE,
  workflowsPath: fileURLToPath(new URL(`./workflows/index.${ext}`, import.meta.url)),
  activities: createActivities({
    db: db.db,
    blobs: new LocalBlobStore(config.BLOB_DIR),
    extractor: new HttpExtractorClient(config.EXTRACTOR_URL),
    notifier: notifierFor(config, (msg, data) => log.info(data, msg)),
    payments: paymentProviderFor(config),
    now: () => new Date(),
    webOrigin: new URL(config.WEB_ORIGIN).origin,
  }),
});

log.info(
  {
    taskQueue: config.TEMPORAL_TASK_QUEUE,
    payments: config.PAYMENT_PROVIDER,
    ...(config.PAYMENT_PROVIDER === "starkbank"
      ? { environment: config.STARKBANK_ENVIRONMENT }
      : {}),
  },
  "worker started",
);
try {
  await worker.run();
} finally {
  await db.close();
  await connection.close();
}
