import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";
import { testDeps } from "./test/deps.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp(
    testDeps({
      readiness: [
        { name: "database", check: async () => undefined },
        {
          name: "temporal",
          check: async () => {
            throw new Error("down");
          },
        },
      ],
    }),
  );
});

afterAll(() => app.close());

describe("app skeleton", () => {
  it("answers the liveness probe", async () => {
    const res = await app.inject({ method: "GET", url: "/healthz" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("reports which dependency is failing on the readiness probe", async () => {
    const res = await app.inject({ method: "GET", url: "/readyz" });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      status: "degraded",
      checks: { database: "ok", temporal: "failing" },
    });
  });

  it("answers unknown routes with a problem document", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/nope?x=1" });
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.json()).toMatchObject({ type: "urn:ap-autopilot:problem:not-found", status: 404 });
  });

  it("echoes a sane request id and replaces a hostile one", async () => {
    const kept = await app.inject({
      method: "GET",
      url: "/healthz",
      headers: { "x-request-id": "abc-12345678" },
    });
    const replaced = await app.inject({
      method: "GET",
      url: "/healthz",
      headers: { "x-request-id": "<script>alert(1)</script>" },
    });
    expect(kept.headers["x-request-id"]).toBe("abc-12345678");
    expect(replaced.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("sends security headers", async () => {
    const res = await app.inject({ method: "GET", url: "/healthz" });
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });

  it("only allows the web origin through CORS", async () => {
    const allowed = await app.inject({
      method: "OPTIONS",
      url: "/api/v1/openapi.json",
      headers: { origin: "http://localhost:3000", "access-control-request-method": "GET" },
    });
    const denied = await app.inject({
      method: "OPTIONS",
      url: "/api/v1/openapi.json",
      headers: { origin: "https://evil.example", "access-control-request-method": "GET" },
    });
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("serves its own OpenAPI document", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ openapi: "3.1.0", info: { title: "AP Autopilot API" } });
  });
});
