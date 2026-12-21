import { paymentEnv } from "@ap/workflows";
import { z } from "zod";

const bool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === "" ? undefined : v));

const ConfigSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    DATABASE_URL: z.url(),
    TEMPORAL_ADDRESS: z.string().default("localhost:7233"),
    TEMPORAL_NAMESPACE: z.string().default("default"),
    TEMPORAL_TASK_QUEUE: z.string().default("invoices"),
    WEB_ORIGIN: z.url().default("http://localhost:5173"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(7 * 24 * 3600),
    COOKIE_SECURE: bool.optional(),
    BLOB_DIR: z.string().default(".data/blobs"),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
    LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    EXTRACTOR_URL: z.url().default("http://localhost:8001"),
    SLACK_BOT_TOKEN: optional,
    SLACK_SIGNING_SECRET: optional,
    SLACK_APPROVALS_CHANNEL: optional,
    INBOUND_EMAIL_SECRET: optional,
    OTEL_EXPORTER_OTLP_ENDPOINT: optional,
    DEMO_MODE: bool.default(false),
    ...paymentEnv,
  })
  .refine((env) => !(env.DEMO_MODE && env.NODE_ENV === "production"), {
    message: "DEMO_MODE edits the audit log on request and cannot run in production",
    path: ["DEMO_MODE"],
  })
  .transform((env) => ({
    env: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    temporal: {
      address: env.TEMPORAL_ADDRESS,
      namespace: env.TEMPORAL_NAMESPACE,
      taskQueue: env.TEMPORAL_TASK_QUEUE,
    },
    webOrigin: new URL(env.WEB_ORIGIN).origin,
    auth: {
      jwtSecret: env.JWT_SECRET,
      accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlSeconds: env.REFRESH_TOKEN_TTL_SECONDS,
      cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === "production",
    },
    blobDir: env.BLOB_DIR,
    maxUploadBytes: env.MAX_UPLOAD_BYTES,
    rateLimit: {
      perMinute: env.RATE_LIMIT_PER_MINUTE,
      loginPerMinute: env.LOGIN_RATE_LIMIT_PER_MINUTE,
    },
    extractorUrl: env.EXTRACTOR_URL,
    slack: {
      botToken: env.SLACK_BOT_TOKEN,
      signingSecret: env.SLACK_SIGNING_SECRET,
      approvalsChannel: env.SLACK_APPROVALS_CHANNEL,
    },
    inboundEmailSecret: env.INBOUND_EMAIL_SECRET,
    otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
    demoMode: env.DEMO_MODE,
    payments: {
      PAYMENT_PROVIDER: env.PAYMENT_PROVIDER,
      STARKBANK_PROJECT_ID: undefined,
      // The API only verifies webhooks, which needs Stark Bank's public key, not ours.
      STARKBANK_PRIVATE_KEY: undefined,
      STARKBANK_ENVIRONMENT: env.STARKBANK_ENVIRONMENT,
      FAKE_PAYMENTS_WEBHOOK_SECRET: env.FAKE_PAYMENTS_WEBHOOK_SECRET,
    },
  }));

export type Config = z.output<typeof ConfigSchema>;

export class ConfigError extends Error {
  override name = "ConfigError";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new ConfigError(`invalid environment:\n${lines.join("\n")}`);
  }
  return parsed.data;
}
