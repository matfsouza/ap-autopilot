import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, buildUrl } from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildUrl", () => {
  it("drops empty query values", () => {
    expect(buildUrl("/invoices", { status: "blocked", q: "", cursor: undefined })).toBe(
      "/api/v1/invoices?status=blocked",
    );
  });
});

describe("api", () => {
  it("sends json with credentials and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api("/x", { method: "POST", json: { a: 1 } })).resolves.toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("include");
    expect(init.body).toBe('{"a":1}');
  });

  it("turns problem+json responses into ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { type: "limit", title: "Fora da alçada", status: 403, detail: "Limite R$ 50.000,00" },
            { status: 403 },
          ),
        ),
    );

    const error = await api("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, title: "Fora da alçada" });
  });

  it("still fails cleanly when the error body is not json", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("oops", { status: 502, statusText: "Bad Gateway" })),
    );
    await expect(api("/x")).rejects.toMatchObject({ status: 502, title: "Bad Gateway" });
  });
});
