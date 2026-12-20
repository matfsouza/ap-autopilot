import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { ReadinessCheck } from "../deps.js";

const Health = z.object({ status: z.literal("ok") });
const Readiness = z
  .object({
    status: z.enum(["ok", "degraded"]),
    checks: z.record(z.string(), z.enum(["ok", "failing"])),
  })
  .meta({ id: "Readiness" });

export const healthRoutes: FastifyPluginAsyncZod<{ readiness: ReadinessCheck[] }> = async (
  app,
  opts,
) => {
  app.get(
    "/healthz",
    { schema: { tags: ["health"], summary: "Liveness probe", response: { 200: Health } } },
    async () => ({ status: "ok" as const }),
  );

  app.get(
    "/readyz",
    {
      schema: {
        tags: ["health"],
        summary: "Readiness probe: database and Temporal reachable",
        response: { 200: Readiness, 503: Readiness },
      },
    },
    async (request, reply) => {
      const results = await Promise.all(
        opts.readiness.map(async (r) => {
          try {
            await r.check();
            return [r.name, "ok"] as const;
          } catch (err) {
            request.log.warn({ err, check: r.name }, "readiness check failed");
            return [r.name, "failing"] as const;
          }
        }),
      );
      const checks = Object.fromEntries(results);
      const ok = results.every(([, s]) => s === "ok");
      return reply.code(ok ? 200 : 503).send({ status: ok ? "ok" : "degraded", checks });
    },
  );
};
