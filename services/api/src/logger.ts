import type { FastifyServerOptions } from "fastify";
import type { Config } from "./config.js";

// LGPD: names, e-mails and documents of people never reach the logs.
export const REDACTED_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.passwordHash",
  "*.email",
  "*.cpf",
  "*.name",
  "*.token",
  "*.refreshToken",
];

type LoggerOptions = Exclude<FastifyServerOptions["logger"], boolean | undefined>;

export function loggerOptions(config: Pick<Config, "logLevel" | "env">): LoggerOptions {
  return {
    level: config.env === "test" ? "silent" : config.logLevel,
    redact: { paths: REDACTED_PATHS, censor: "[redacted]" },
    serializers: {
      req: (req) => ({ method: req.method, url: req.url.split("?")[0] ?? "", id: req.id }),
    },
  };
}
