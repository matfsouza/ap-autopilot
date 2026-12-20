import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import { conflict, notFound, problemResponses } from "../problem.js";
import type { ReconciliationService } from "../reconciliation/service.js";
import type { AuditTamperer } from "./tamper.js";

const secured = { security: [{ session: [] }], tags: ["demo"] };

/** Registered only with DEMO_MODE=true, which config refuses in production. */
interface Options {
  tamperer: AuditTamperer;
  reconciliation: ReconciliationService;
}

export const demoRoutes: FastifyPluginAsyncZod<Options> = async (
  app,
  { tamperer, reconciliation },
) => {
  app.addHook("preHandler", requireAuth);

  app.post(
    "/demo/tamper",
    {
      schema: {
        ...secured,
        summary: "Edit one stored audit event behind the trigger's back (demo mode only)",
        response: {
          200: z.object({ seq: z.number().int(), original: z.string() }),
          ...problemResponses,
        },
      },
    },
    async (request) => {
      const result = await tamperer.tamper(principalOf(request).tenantId);
      if (!result) throw conflict("The audit log is empty, so there is nothing to edit");
      return result;
    },
  );

  app.post(
    "/demo/restore",
    {
      schema: {
        ...secured,
        summary: "Put back the event edited by /demo/tamper",
        body: z.object({ seq: z.number().int().nonnegative(), original: z.string().optional() }),
        response: { 204: z.null(), ...problemResponses },
      },
    },
    async (request, reply) => {
      const restored = await tamperer.restore(principalOf(request).tenantId, request.body.seq);
      if (!restored) throw notFound("Edited event");
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/demo/sample-statement.ofx",
    {
      schema: {
        ...secured,
        summary: "An OFX statement built from the tenant's paid, unreconciled invoices",
        produces: ["application/x-ofx"],
      },
    },
    async (request, reply) => {
      const ofx = await reconciliation.sampleStatement(principalOf(request).tenantId);
      return reply
        .header("content-type", "application/x-ofx; charset=utf-8")
        .header("content-disposition", 'attachment; filename="extrato-exemplo.ofx"')
        .header("cache-control", "private, no-store")
        .send(ofx);
    },
  );
};
