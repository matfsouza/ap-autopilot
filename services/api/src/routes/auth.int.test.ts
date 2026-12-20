import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cookieHeader, createHarness, PASSWORD, type Harness } from "../test/harness.js";
import { TEST_ORIGIN } from "../test/deps.js";

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});

afterAll(() => h.close());

const login = (email: string, password: string) =>
  h.app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { origin: TEST_ORIGIN },
    payload: { email, password },
  });

describe("auth", () => {
  it("signs in and sets httpOnly SameSite=Strict cookies", async () => {
    const res = await login(h.users.manager.email, PASSWORD);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ role: "manager", approvalLimitCentavos: 5_000_000 });
    const session = res.cookies.find((c) => c.name === "ap_session");
    const refresh = res.cookies.find((c) => c.name === "ap_refresh");
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
    expect(refresh).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/api/v1/auth" });
  });

  it("accepts the e-mail in any case", async () => {
    expect((await login(h.users.analyst.email.toUpperCase(), PASSWORD)).statusCode).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown e-mail", async () => {
    const wrong = await login(h.users.manager.email, "nope");
    const unknown = await login("ghost@test.dev", "nope");
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.headers["content-type"]).toContain("application/problem+json");
  });

  it("validates the login body", async () => {
    const res = await login("not-an-email", "");
    expect(res.statusCode).toBe(400);
    expect(res.json().errors.map((e: { path: string }) => e.path)).toEqual([
      "body.email",
      "body.password",
    ]);
  });

  it("returns the signed-in user from /auth/me", async () => {
    const request = await h.as(h.users.director);
    const res = await request({ method: "GET", url: "/api/v1/auth/me" });
    expect(res.json()).toMatchObject({ id: h.users.director.id, role: "director" });
  });

  it("refuses /auth/me without a session", async () => {
    const res = await h.app.inject({ method: "GET", url: "/api/v1/auth/me" });
    expect(res.statusCode).toBe(401);
  });

  it("rotates the refresh token and revokes everything when an old one is replayed", async () => {
    const first = await login(h.users.analyst.email, PASSWORD);
    const oldCookie = cookieHeader(first);
    const refresh = (cookie: string) =>
      h.app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        headers: { origin: TEST_ORIGIN, cookie },
      });

    const rotated = await refresh(oldCookie);
    expect(rotated.statusCode).toBe(200);
    const newCookie = cookieHeader(rotated);

    expect((await refresh(oldCookie)).statusCode).toBe(401);
    expect((await refresh(newCookie)).statusCode).toBe(401);
  });

  it("logs out by revoking the refresh token", async () => {
    const first = await login(h.users.analyst.email, PASSWORD);
    const cookie = cookieHeader(first);
    const out = await h.app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin: TEST_ORIGIN, cookie },
    });
    expect(out.statusCode).toBe(200);
    const again = await h.app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { origin: TEST_ORIGIN, cookie },
    });
    expect(again.statusCode).toBe(401);
  });

  it("blocks cookie-authenticated writes from another origin", async () => {
    const first = await login(h.users.analyst.email, PASSWORD);
    const res = await h.app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin: "https://evil.example", cookie: cookieHeader(first) },
    });
    expect(res.statusCode).toBe(403);
  });
});
