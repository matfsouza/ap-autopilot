import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createDb, type DbHandle } from "./client.js";
import { migrate } from "./migrate.js";

export interface TestDatabase extends DbHandle {
  url: string;
  drop: () => Promise<void>;
}

export function testDatabaseUrl(): string {
  return (
    process.env["TEST_DATABASE_URL"] ??
    process.env["DATABASE_URL"] ??
    "postgres://ap:ap_dev_only@localhost:5432/ap_autopilot"
  );
}

/** Creates a throwaway, fully migrated database so test files never share state. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const adminUrl = testDatabaseUrl();
  const name = `ap_test_${randomBytes(6).toString("hex")}`;
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`create database ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const migrator = postgres(url.toString(), { max: 1, onnotice: () => undefined });
  await migrate(migrator);
  await migrator.end();
  const handle = createDb(url.toString(), { max: 4 });
  return {
    ...handle,
    url: url.toString(),
    drop: async () => {
      await handle.close();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}
