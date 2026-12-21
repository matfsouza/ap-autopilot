import { z } from "zod";
import { checkPaymentEnv, paymentEnv } from "./payments/factory.js";

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === "" ? undefined : v));

export const WorkerConfigSchema = z
  .object({
    DATABASE_URL: z.url(),
    TEMPORAL_ADDRESS: z.string().default("localhost:7233"),
    TEMPORAL_NAMESPACE: z.string().default("default"),
    TEMPORAL_TASK_QUEUE: z.string().default("invoices"),
    BLOB_DIR: z.string().default(".data/blobs"),
    EXTRACTOR_URL: z.url().default("http://localhost:8001"),
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    LOG_LEVEL: z.string().default("info"),
    SLACK_BOT_TOKEN: optional,
    SLACK_APPROVALS_CHANNEL: optional,
    ...paymentEnv,
  })
  .superRefine(checkPaymentEnv);

export type WorkerConfig = z.infer<typeof WorkerConfigSchema>;
