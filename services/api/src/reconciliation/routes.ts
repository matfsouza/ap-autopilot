import multipart from "@fastify/multipart";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import { badRequest, problemResponses, ProblemSchema, unsupportedMediaType } from "../problem.js";
import { decodeStatement } from "./decode.js";
import { ReconciliationResultSchema, ReconciliationSchema } from "./schemas.js";
import type { ReconciliationService } from "./service.js";

interface Options {
  reconciliation: ReconciliationService;
  maxUploadBytes: number;
}

const secured = { security: [{ session: [] }], tags: ["reconciliation"] };

export const reconciliationRoutes: FastifyPluginAsyncZod<Options> = async (
  app,
  { reconciliation, maxUploadBytes },
) => {
  await app.register(multipart, {
    limits: { fileSize: maxUploadBytes, files: 1, fields: 0, parts: 2, headerPairs: 100 },
  });
  app.addHook("preHandler", requireAuth);

  app.post(
    "/bank-statements",
    {
      schema: {
        ...secured,
        summary: "Import an OFX statement and match its debits to paid invoices",
        description: `Debits match payments of the same amount posted within 3 days; a CNPJ or payee name in the memo breaks ties. Anything still tied comes back as ambiguous for a person to settle.`,
        consumes: ["multipart/form-data"],
        response: { 200: ReconciliationResultSchema, 413: ProblemSchema, ...problemResponses },
      },
    },
    async (request) => {
      const principal = principalOf(request);
      if (!request.isMultipart()) throw badRequest("Send the statement as multipart/form-data");
      const file = await request.file();
      if (!file || file.fieldname !== "file") throw badRequest("Missing `file` field");
      const text = decodeStatement(await file.toBuffer());
      if (text === null) throw unsupportedMediaType("Only OFX statements are accepted");
      return reconciliation.importStatement({
        tenantId: principal.tenantId,
        userId: principal.userId,
        fileName: file.filename.slice(0, 200),
        text,
      });
    },
  );

  app.get(
    "/reconciliations",
    {
      schema: {
        ...secured,
        summary: "Imported statements, newest first, with their match counts",
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }),
        response: { 200: z.array(ReconciliationSchema), ...problemResponses },
      },
    },
    async (request) => reconciliation.history(principalOf(request).tenantId, request.query.limit),
  );
};
