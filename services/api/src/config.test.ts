import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.js";

const base = {
  DATABASE_URL: "postgres://ap:x@localhost:5432/ap",
  JWT_SECRET: "x".repeat(32),
};

describe("loadConfig", () => {
  it("applies defaults for local development", () => {
    const config = loadConfig(base);
    expect(config.port).toBe(3001);
    expect(config.webOrigin).toBe("http://localhost:3000");
    expect(config.auth.cookieSecure).toBe(false);
    expect(config.maxUploadBytes).toBe(10 * 1024 * 1024);
  });

  it("uses secure cookies in production unless told otherwise", () => {
    expect(loadConfig({ ...base, NODE_ENV: "production" }).auth.cookieSecure).toBe(true);
  });

  it("treats blank optional values as unset", () => {
    expect(loadConfig({ ...base, SLACK_BOT_TOKEN: "  " }).slack.botToken).toBeUndefined();
  });

  it("refuses a short JWT secret and names the variable", () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: "short" })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });

  it("normalizes the web origin so a trailing slash does not break CORS", () => {
    expect(loadConfig({ ...base, WEB_ORIGIN: "http://localhost:3000/" }).webOrigin).toBe(
      "http://localhost:3000",
    );
  });
});

describe("DEMO_MODE", () => {
  it("is off unless asked for", () => {
    expect(loadConfig(base).demoMode).toBe(false);
  });

  it("cannot be combined with production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", DEMO_MODE: "true" })).toThrow(
      /DEMO_MODE/,
    );
  });
});
