// Loaded with --import before the entry point so tracing can patch http and pino.
process.env["OTEL_SERVICE_NAME"] ??= "ap-api";
await import("@ap/telemetry/register");
