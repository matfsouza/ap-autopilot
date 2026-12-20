import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { blobKey, InvalidBlobKeyError } from "./blob-store.js";
import { LocalBlobStore } from "./local.js";

const tenant = "1a2b3c4d-2222-4d4d-9999-123456789abc";
const sha = "a".repeat(64);

describe("LocalBlobStore", () => {
  it("stores and reads back bytes", async () => {
    const store = new LocalBlobStore(await mkdtemp(join(tmpdir(), "blobs-")));
    await store.put(blobKey(tenant, sha), Buffer.from("%PDF-1.7"));
    expect((await store.get(blobKey(tenant, sha)))?.toString()).toBe("%PDF-1.7");
  });

  it("returns null for a missing blob", async () => {
    const store = new LocalBlobStore(await mkdtemp(join(tmpdir(), "blobs-")));
    expect(await store.get(blobKey(tenant, "b".repeat(64)))).toBeNull();
  });

  it.each(["../../etc/passwd", `${tenant}/../../x`, `${tenant}/${"a".repeat(63)}`, ""])(
    "refuses the key %j",
    async (key) => {
      const store = new LocalBlobStore(await mkdtemp(join(tmpdir(), "blobs-")));
      await expect(store.get(key)).rejects.toBeInstanceOf(InvalidBlobKeyError);
    },
  );
});
