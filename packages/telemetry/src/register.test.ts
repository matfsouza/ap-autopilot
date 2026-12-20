import { spawn } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const register = new URL("./register.ts", import.meta.url).href;
const app = fileURLToPath(new URL("../test/traced-app.mjs", import.meta.url));

const body = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let data = "";
    req.on("data", (chunk: Buffer) => (data += chunk.toString("latin1")));
    req.on("end", () => resolve(data));
  });

function run(withEndpoint: boolean) {
  return new Promise<{ stdout: string; received: { path: string; body: string }[] }>(
    (resolve, reject) => {
      const received: { path: string; body: string }[] = [];
      const collector = createServer((req, res) => {
        void body(req).then((text) => {
          received.push({ path: req.url ?? "", body: text });
          res.end("{}");
        });
      });
      collector.listen(0, "127.0.0.1", () => {
        const { port } = collector.address() as AddressInfo;
        const child = spawn(process.execPath, ["--import", "tsx", "--import", register, app], {
          env: {
            ...process.env,
            OTEL_SERVICE_NAME: "ap-telemetry-test",
            OTEL_EXPORTER_OTLP_ENDPOINT: withEndpoint ? `http://127.0.0.1:${port}` : "",
          },
          stdio: ["ignore", "pipe", "inherit"],
        });
        let stdout = "";
        child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
        child.on("error", reject);
        child.on("exit", () =>
          setTimeout(() => collector.close(() => resolve({ stdout, received })), 300),
        );
      });
    },
  );
}

describe("telemetry register", () => {
  it("exports traces and puts trace ids on logs, skipping health probes", async () => {
    const { stdout, received } = await run(true);
    const traces = received.filter((r) => r.path === "/v1/traces");
    expect(traces.length).toBeGreaterThan(0);
    expect(traces.some((t) => t.body.includes("ap-telemetry-test"))).toBe(true);
    expect(received.some((r) => r.path === "/v1/logs")).toBe(false);

    const [health, real] = stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(health).not.toHaveProperty("trace_id");
    expect(real).toHaveProperty("trace_id");
  }, 30_000);

  it("does nothing without an endpoint", async () => {
    const { stdout, received } = await run(false);
    expect(received).toEqual([]);
    expect(stdout).not.toContain("trace_id");
  }, 30_000);
});
