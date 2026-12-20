import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer, type Socket } from "node:net";
import { fileURLToPath } from "node:url";

const SERVICE_DIR = fileURLToPath(new URL("../../services/extractor/", import.meta.url));
const FIXTURES_DIR = fileURLToPath(new URL("../../services/extractor/fixtures/", import.meta.url));
const STARTUP_TIMEOUT_MS = 120_000;

export class ExtractorStartError extends Error {
  override name = "ExtractorStartError";
}

let started: Promise<string> | undefined;

/**
 * Base URL of the extractor under test: `EXTRACTOR_URL` when set, otherwise a
 * local copy started once per process with the fake provider, which answers
 * from the golden files so CI needs no key and no network.
 */
export function extractorBaseUrl(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const configured = env.EXTRACTOR_URL?.trim();
  if (configured) return Promise.resolve(configured.replace(/\/+$/, ""));
  started ??= startFakeExtractor(env);
  return started;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new ExtractorStartError("could not reserve a port")),
      );
    });
  });
}

// On Windows `uv run` does not take uvicorn down with it, so kill the tree.
function stop(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", `${child.pid}`, "/t", "/f"], { stdio: "ignore" });
  } else {
    child.kill();
  }
}

async function startFakeExtractor(env: NodeJS.ProcessEnv): Promise<string> {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    env.UV_BIN ?? "uv",
    ["run", "--locked", "uvicorn", "extractor.app:app", "--host", "127.0.0.1", "--port", `${port}`],
    {
      cwd: SERVICE_DIR,
      env: { ...env, LLM_PROVIDER: "fake", FAKE_FIXTURES_DIR: FIXTURES_DIR, LOG_LEVEL: "WARNING" },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  // The CLI sets an exit code and lets the event loop drain, so the server
  // must not keep the process alive. It is killed when the process exits.
  child.unref();
  (child.stderr as Socket).unref();
  process.once("exit", () => stop(child));

  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-2000);
  });

  let exited: string | undefined;
  child.once("error", (error) => {
    exited = `could not run ${env.UV_BIN ?? "uv"} (${error.message}); install uv or set EXTRACTOR_URL`;
  });
  child.once("exit", (code) => {
    exited ??= `extractor exited with code ${code}: ${stderr.trim()}`;
  });

  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (exited) throw new ExtractorStartError(exited);
    try {
      const response = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return url;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  stop(child);
  throw new ExtractorStartError(
    `extractor did not answer /healthz within ${STARTUP_TIMEOUT_MS} ms`,
  );
}
