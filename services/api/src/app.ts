import { randomUUID } from "node:crypto";
import swagger from "@fastify/swagger";
import Fastify, { type FastifyInstance } from "fastify";
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import type { AppDeps } from "./deps.js";
import { loggerOptions } from "./logger.js";
import { registerErrorHandling } from "./plugins/error-handler.js";
import { registerSecurity } from "./plugins/security.js";
import { healthRoutes } from "./routes/health.js";

const REQUEST_ID = /^[\w-]{8,64}$/;

export const API_PREFIX = "/api/v1";

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: loggerOptions(deps.config),
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      return typeof incoming === "string" && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    },
    trustProxy: deps.config.env === "production",
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  app.addHook("onSend", async (request, reply) => {
    reply.header("x-request-id", request.id);
  });

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "AP Autopilot API",
        version: "1.0.0",
        description:
          "Accounts-payable automation. Errors follow RFC 9457 (application/problem+json).",
      },
      servers: [{ url: "http://localhost:3001" }],
      components: {
        securitySchemes: { session: { type: "apiKey", in: "cookie", name: "ap_session" } },
      },
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });

  await registerSecurity(app, deps.config);
  await app.register(healthRoutes, { readiness: deps.readiness });

  await app.register(
    async (api) => {
      api.get("/openapi.json", { schema: { hide: true } }, async () => api.swagger());
    },
    { prefix: API_PREFIX },
  );

  return app;
}
