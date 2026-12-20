import { invoices, withTenant, type Database } from "@ap/db";
import { eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import { IdParamsSchema } from "../invoices/schemas.js";
import { notFound, problemResponses } from "../problem.js";
import { invoiceAuditTrail, recentAuditEvents, verifyChain } from "./queries.js";
import {
  AuditEventSchema,
  AuditEventsQuerySchema,
  AuditVerificationSchema,
  AuditVerifyQuerySchema,
} from "./schemas.js";

const secured = { security: [{ session: [] }], tags: ["audit"] };

export const auditRoutes: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  app.addHook("preHandler", requireAuth);

  app.get(
    "/invoices/:id/audit",
    {
      schema: {
        ...secured,
        summary: "The invoice's entries in the tenant's hash-chained audit log",
        params: IdParamsSchema,
        response: { 200: z.array(AuditEventSchema), ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      return withTenant(db, tenantId, async (tx) => {
        const [found] = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.id, request.params.id))
          .limit(1);
        if (!found) throw notFound("Invoice");
        return invoiceAuditTrail(tx, found.id);
      });
    },
  );

  app.get(
    "/audit/events",
    {
      schema: {
        ...secured,
        summary: "Most recent events in the tenant's audit chain, newest first",
        querystring: AuditEventsQuerySchema,
        response: { 200: z.array(AuditEventSchema), ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      return withTenant(db, tenantId, (tx) => recentAuditEvents(tx, request.query.limit));
    },
  );

  app.get(
    "/audit/verify",
    {
      schema: {
        ...secured,
        summary: "Recompute every hash in the tenant's audit chain",
        description:
          "Pass `expectedHead` (a head you stored earlier) to also detect events cut from the end of the chain.",
        querystring: AuditVerifyQuerySchema,
        response: { 200: AuditVerificationSchema, ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      return withTenant(db, tenantId, (tx) =>
        verifyChain(tx, tenantId, request.query.expectedHead),
      );
    },
  );
};
