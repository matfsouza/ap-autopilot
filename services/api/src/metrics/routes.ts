import { withTenant, type Database } from "@ap/db";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import { problemResponses } from "../problem.js";
import { metricsSummary } from "./queries.js";
import { MetricsSummarySchema } from "./schemas.js";

interface Options {
  db: Database;
  now: () => Date;
}

export const metricsRoutes: FastifyPluginAsyncZod<Options> = async (app, { db, now }) => {
  app.get(
    "/metrics/summary",
    {
      preHandler: requireAuth,
      schema: {
        security: [{ session: [] }],
        tags: ["metrics"],
        summary: "Dashboard numbers for the tenant, with the last seven days in São Paulo time",
        response: { 200: MetricsSummarySchema, ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      return withTenant(db, tenantId, (tx) => metricsSummary(tx, now()));
    },
  );
};
