import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, escapeLike } from "./pagination.js";
import { HttpProblem } from "./problem.js";

describe("cursor", () => {
  it("round-trips a postgres timestamp with microseconds", () => {
    const at = "2026-12-20 12:00:00.123456+00";
    const id = "7d1c2a3e-1111-4c4c-8888-123456789abc";
    expect(decodeCursor(encodeCursor(at, id))).toEqual({ at, id });
  });

  it.each([
    "",
    "!!!",
    Buffer.from('["x","y"]').toString("base64url"),
    Buffer.from("{}").toString("base64url"),
  ])("rejects a tampered cursor %j with a 400", (cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(HttpProblem);
  });
});

describe("escapeLike", () => {
  it("escapes wildcards so a search for 100% does not match everything", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});
