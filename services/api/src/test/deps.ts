import { createDb } from "@ap/db";
import { MemoryBlobStore } from "@ap/blobs";
import { FakePaymentProvider } from "@ap/workflows";
import { loadConfig, type Config } from "../config.js";
import type { AppDeps } from "../deps.js";
import { RecordingWorkflowGateway } from "../workflows/gateway.js";

export const TEST_ORIGIN = "http://localhost:3000";
export const TEST_WEBHOOK_SECRET = "test-webhook-secret";

export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://ap:unused@127.0.0.1:1/unused",
    JWT_SECRET: "test-secret-that-is-long-enough-to-pass",
    WEB_ORIGIN: TEST_ORIGIN,
    FAKE_PAYMENTS_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    ...overrides,
  });
}

/** Deps that never open a connection unless a test actually queries. */
export function testDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const config = overrides.config ?? testConfig();
  return {
    config,
    db: createDb(config.databaseUrl, { max: 1 }),
    blobs: new MemoryBlobStore(),
    workflows: new RecordingWorkflowGateway(),
    payments: new FakePaymentProvider({ webhookSecret: TEST_WEBHOOK_SECRET }),
    readiness: [],
    now: () => new Date("2026-12-20T12:00:00Z"),
    ...overrides,
  };
}
