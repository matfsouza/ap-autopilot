import { NodeSDK } from "@opentelemetry/sdk-node";
import type { SpanExporter } from "@opentelemetry/sdk-trace";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from "@opentelemetry/semantic-conventions";

const UNTRACED_PATHS = new Set(["/healthz", "/readyz"]);

export interface TelemetryOptions {
  serviceName: string;
  serviceVersion?: string;
  /** Base OTLP/HTTP endpoint, e.g. http://localhost:4318. */
  endpoint?: string;
  /** Overrides the OTLP exporter; tests pass an in-memory one. */
  exporter?: SpanExporter;
}

export interface Telemetry {
  shutdown(): Promise<void>;
}

/**
 * Traces inbound HTTP, outbound fetch (the extractor) and stamps trace ids
 * on pino logs. Logs themselves stay on stdout, after pino's redaction,
 * instead of being shipped raw. Health probes are left out so they do not
 * drown real traffic.
 */
export function startTelemetry(options: TelemetryOptions): Telemetry {
  const exporter =
    options.exporter ??
    new OTLPTraceExporter({ url: `${(options.endpoint ?? "").replace(/\/$/, "")}/v1/traces` });
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: options.serviceName,
      ...(options.serviceVersion ? { [ATTR_SERVICE_VERSION]: options.serviceVersion } : {}),
    }),
    traceExporter: exporter,
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (request: { url?: string | undefined }) =>
          UNTRACED_PATHS.has((request.url ?? "").split("?")[0] ?? ""),
      }),
      new UndiciInstrumentation(),
      new PinoInstrumentation({ disableLogSending: true }),
    ],
  });
  sdk.start();
  return { shutdown: () => sdk.shutdown() };
}
