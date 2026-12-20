import { describe, expect, it } from "vitest";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password.js";

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("correct horse battery stapler", hash)).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("treats composed and decomposed accents as the same password", async () => {
    const hash = await hashPassword("s\u00e9nha");
    expect(await verifyPassword("se\u0301nha", hash)).toBe(true);
  });

  it("rejects malformed stored hashes instead of throwing", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "bcrypt$whatever")).toBe(false);
  });

  it("never matches the dummy hash used for unknown users", async () => {
    expect(await verifyPassword("", DUMMY_HASH)).toBe(false);
  });

  it("refuses absurdly long passwords without hashing them", async () => {
    const hash = await hashPassword("short");
    expect(await verifyPassword("a".repeat(5000), hash)).toBe(false);
  });
});
