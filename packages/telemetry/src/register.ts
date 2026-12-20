import { register } from "node:module";
import { startTelemetry } from "./index.js";

// Loaded with `node --import @ap/telemetry/register` so instrumentation is in
// place before http and pino are imported. Does nothing without an endpoint.
const endpoint = process.env["OTEL_EXPORTER_OTLP_ENDPOINT"]?.trim();
if (endpoint) {
  // ESM imports bypass require hooks; this loader lets the instrumentations patch them.
  register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);
  const telemetry = startTelemetry({
    serviceName: process.env["OTEL_SERVICE_NAME"] ?? "ap-autopilot",
    endpoint,
  });
  const flush = () => void telemetry.shutdown().catch(() => undefined);
  process.once("beforeExit", flush);
  process.once("SIGTERM", flush);
  process.once("SIGINT", flush);
}
