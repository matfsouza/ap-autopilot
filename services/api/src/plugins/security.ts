import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import type { Config } from "../config.js";
import { forbidden } from "../problem.js";
import { SESSION_COOKIE } from "../auth/cookies.js";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

declare module "fastify" {
  interface FastifyContextConfig {
    /** Webhooks authenticate with their own signatures instead of the session cookie. */
    skipOriginCheck?: boolean;
  }
}

export async function registerSecurity(app: FastifyInstance, config: Config): Promise<void> {
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: "same-site" },
    hsts: config.env === "production",
  });

  await app.register(cors, {
    origin: [config.webOrigin],
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    exposedHeaders: ["x-request-id"],
    maxAge: 600,
  });

  await app.register(rateLimit, {
    max: config.rateLimit.perMinute,
    timeWindow: "1 minute",
    allowList: (req) => req.url === "/healthz" || req.url === "/readyz",
  });

  // SameSite=Strict already blocks most CSRF; the origin check covers older
  // browsers and same-site subdomains.
  app.addHook("onRequest", async (request) => {
    if (!UNSAFE.has(request.method) || request.routeOptions.config.skipOriginCheck) return;
    if (request.headers.cookie?.includes(`${SESSION_COOKIE}=`) !== true) return;
    const origin = request.headers.origin;
    if (origin !== config.webOrigin) {
      throw forbidden("Cross-origin request blocked");
    }
  });
}
