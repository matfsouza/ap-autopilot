import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadMigrations, migrate, MigrationDriftError } from "./migrate.js";
import { createTestDatabase, type TestDatabase } from "./testing.js";

let t: TestDatabase;

beforeAll(async () => {
  t = await createTestDatabase();
});

afterAll(() => t.drop());

describe("migrations", () => {
  it("are numbered without gaps", async () => {
    const versions = (await loadMigrations()).map((m) => m.version);
    expect(versions).toEqual(versions.map((_, i) => i + 1));
  });

  it("do nothing when run again", async () => {
    expect(await migrate(t.sql)).toEqual([]);
  });

  it("refuse to run when an applied file was edited", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ap-migrations-"));
    const [first] = await loadMigrations();
    if (!first) throw new Error("no migrations found");
    await writeFile(join(dir, first.name), `${first.sql}\n-- edited`);
    await expect(migrate(t.sql, dir)).rejects.toBeInstanceOf(MigrationDriftError);
  });
});
