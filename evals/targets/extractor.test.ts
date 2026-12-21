import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import extract, { toOutput } from "./extractor.ts";

const field = (value: string | number | null, confidence = 0.9) => ({
  value,
  confidence,
  evidence: null,
});

const response = {
  document_type: "boleto",
  provider: "gemini",
  model: "gemini-3.5-flash-lite",
  prompt_version: "extract-v1",
  fields: {
    supplier_cnpj: field("48173926000105", 0.97),
    beneficiary_cnpj: field("84627519000194"),
    total_centavos: field(115000),
    pix_key: field(null, 0),
  },
  items: [],
  warnings: [
    { code: "beneficiary_differs_from_supplier", field: "beneficiary_cnpj", message: "x" },
  ],
  usage: { input_tokens: 1830, output_tokens: 410, cost_usd: 0.0012 },
  latency_ms: 2140,
};

describe("toOutput", () => {
  it("flattens fields to values and warnings to flags", () => {
    const { output, usage } = toOutput(response);
    expect(output.fields).toEqual({
      supplier_cnpj: "48173926000105",
      beneficiary_cnpj: "84627519000194",
      total_centavos: 115000,
      pix_key: null,
    });
    expect(output.confidence.supplier_cnpj).toBe(0.97);
    expect(output.flags).toEqual({ beneficiary_differs_from_supplier: true });
    expect(usage).toEqual({ inputTokens: 1830, outputTokens: 410, costUsd: 0.0012 });
  });

  it("rejects a body that does not follow the extractor contract", () => {
    expect(() => toOutput({ ...response, fields: { total_centavos: 1 } })).toThrow();
  });
});

describe("extract over HTTP", () => {
  let server: Server;
  let status = 200;
  let body: unknown = response;
  const received: string[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = "";
      req.setEncoding("latin1");
      req.on("data", (chunk: string) => (raw += chunk));
      req.on("end", () => {
        received.push(`${req.method} ${req.url} ${raw.includes("%PDF") ? "pdf" : "empty"}`);
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    vi.stubEnv("EXTRACTOR_URL", `http://127.0.0.1:${port}/`);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    server.close();
  });

  const signal = new AbortController().signal;

  it("posts the fixture to EXTRACTOR_URL", async () => {
    const result = await extract({ fixture: "boleto/simple.pdf" }, { signal });
    expect(received.at(-1)).toBe("POST /v1/extract pdf");
    expect(result.output.provider).toBe("gemini");
  });

  it("fails the run with the error code when the extractor refuses", async () => {
    status = 502;
    body = { code: "provider_error", message: "upstream", retryable: true };
    await expect(extract({ fixture: "boleto/simple.pdf" }, { signal })).rejects.toThrow(
      "extractor answered 502: provider_error",
    );
  });

  it("refuses paths outside the fixtures folder", async () => {
    for (const fixture of ["../../../package.json", "boleto/simple.json", "/etc/passwd"]) {
      await expect(extract({ fixture }, { signal })).rejects.toThrow();
    }
  });
});
