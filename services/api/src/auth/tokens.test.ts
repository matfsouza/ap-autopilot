import { describe, expect, it } from "vitest";
import { hashRefreshToken, newRefreshToken, TokenService } from "./tokens.js";

const principal = {
  userId: "7d1c2a3e-1111-4c4c-8888-123456789abc",
  tenantId: "1a2b3c4d-2222-4d4d-9999-123456789abc",
  role: "manager" as const,
};
const secret = "a-test-secret-that-is-long-enough!!";

describe("TokenService", () => {
  it("round-trips a principal", async () => {
    const tokens = new TokenService(secret, 900, () => new Date("2026-12-20T12:00:00Z"));
    expect(await tokens.verify(await tokens.sign(principal))).toEqual(principal);
  });

  it("rejects an expired token", async () => {
    let now = new Date("2026-12-20T12:00:00Z");
    const tokens = new TokenService(secret, 900, () => now);
    const token = await tokens.sign(principal);
    now = new Date("2026-12-20T12:15:01Z");
    expect(await tokens.verify(token)).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const clock = () => new Date("2026-12-20T12:00:00Z");
    const other = new TokenService("another-secret-that-is-long-enough!", 900, clock);
    const ours = new TokenService(secret, 900, clock);
    expect(await ours.verify(await other.sign(principal))).toBeNull();
  });

  it("rejects an unsigned token", async () => {
    const tokens = new TokenService(secret, 900, () => new Date("2026-12-20T12:00:00Z"));
    const [header, payload] = (await tokens.sign(principal)).split(".");
    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    expect(await tokens.verify(`${none}.${payload}.`)).toBeNull();
    expect(header).toBeDefined();
  });

  it("rejects garbage", async () => {
    const tokens = new TokenService(secret, 900, () => new Date());
    expect(await tokens.verify("not.a.jwt")).toBeNull();
  });
});

describe("refresh tokens", () => {
  it("stores only a hash of the token", () => {
    const { token, hash } = newRefreshToken();
    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).not.toContain(token);
    expect(token.length).toBeGreaterThanOrEqual(43);
  });
});
