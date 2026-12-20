import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySlackSignature } from "./slack-signature.js";

const secret = "8f742231b10e8888abcd99yyyzzz85a5";
const now = new Date("2026-12-20T12:00:00Z");
const ts = String(now.getTime() / 1000);
const body = "payload=%7B%22type%22%3A%22block_actions%22%7D";
const sign = (t: string, b: string, s = secret) =>
  `v0=${createHmac("sha256", s).update(`v0:${t}:${b}`).digest("hex")}`;

describe("verifySlackSignature", () => {
  it("accepts a correctly signed, fresh request", () => {
    expect(
      verifySlackSignature({
        secret,
        timestamp: ts,
        signature: sign(ts, body),
        rawBody: body,
        now,
      }),
    ).toBe(true);
  });

  it("rejects a tampered body", () => {
    expect(
      verifySlackSignature({
        secret,
        timestamp: ts,
        signature: sign(ts, body),
        rawBody: `${body}x`,
        now,
      }),
    ).toBe(false);
  });

  it("rejects a replay older than five minutes", () => {
    const old = String(now.getTime() / 1000 - 301);
    expect(
      verifySlackSignature({
        secret,
        timestamp: old,
        signature: sign(old, body),
        rawBody: body,
        now,
      }),
    ).toBe(false);
  });

  it("rejects a signature made with another secret", () => {
    expect(
      verifySlackSignature({
        secret,
        timestamp: ts,
        signature: sign(ts, body, "other"),
        rawBody: body,
        now,
      }),
    ).toBe(false);
  });

  it.each([undefined, "", "v0=abc", "not-hex"])("rejects the signature %j", (signature) => {
    expect(verifySlackSignature({ secret, timestamp: ts, signature, rawBody: body, now })).toBe(
      false,
    );
  });

  it("rejects a non-numeric timestamp", () => {
    expect(
      verifySlackSignature({
        secret,
        timestamp: "1e9",
        signature: sign("1e9", body),
        rawBody: body,
        now,
      }),
    ).toBe(false);
  });
});
