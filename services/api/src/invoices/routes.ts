import { invoices, withTenant, type Database } from "@ap/db";
import multipart from "@fastify/multipart";
import { eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import type { BlobStore } from "../blobs/blob-store.js";
import { badRequest, notFound, problemResponses, ProblemSchema } from "../problem.js";
import type { InvoiceIntake } from "./intake.js";
import { getInvoiceDetail, listInvoices } from "./queries.js";
import {
  IdParamsSchema,
  InvoiceDetailSchema,
  InvoiceListQuerySchema,
  InvoiceListSchema,
  UploadAcceptedSchema,
} from "./schemas.js";

interface Options {
  db: Database;
  blobs: BlobStore;
  intake: InvoiceIntake;
  maxUploadBytes: number;
}

const secured = { security: [{ session: [] }], tags: ["invoices"] };

export const invoiceRoutes: FastifyPluginAsyncZod<Options> = async (
  app,
  { db, blobs, intake, maxUploadBytes },
) => {
  await app.register(multipart, {
    limits: { fileSize: maxUploadBytes, files: 1, fields: 0, parts: 2, headerPairs: 100 },
  });

  app.addHook("preHandler", requireAuth);

  app.post(
    "/invoices",
    {
      schema: {
        ...secured,
        summary: "Upload an NF-e XML, PDF or image (multipart field `file`, up to 10 MB)",
        consumes: ["multipart/form-data"],
        response: { 202: UploadAcceptedSchema, 413: ProblemSchema, ...problemResponses },
      },
    },
    async (request, reply) => {
      const principal = principalOf(request);
      if (!request.isMultipart())
        throw badRequest("Send the document as multipart/form-data in a `file` field");
      const file = await request.file();
      if (!file || file.fieldname !== "file") throw badRequest("Missing `file` field");
      const data = await file.toBuffer();
      if (data.length === 0) throw badRequest("The file is empty");
      const accepted = await intake.receive({
        tenantId: principal.tenantId,
        userId: principal.userId,
        fileName: file.filename,
        data,
        via: "upload",
      });
      return reply.code(202).send(accepted);
    },
  );

  app.get(
    "/invoices",
    {
      schema: {
        ...secured,
        summary: "List invoices, newest first, with keyset pagination",
        querystring: InvoiceListQuerySchema,
        response: { 200: InvoiceListSchema, ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      return withTenant(db, tenantId, (tx) => listInvoices(tx, request.query));
    },
  );

  app.get(
    "/invoices/:id",
    {
      schema: {
        ...secured,
        summary: "Everything known about one invoice",
        params: IdParamsSchema,
        response: { 200: InvoiceDetailSchema, ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId } = principalOf(request);
      const detail = await withTenant(db, tenantId, (tx) =>
        getInvoiceDetail(tx, request.params.id),
      );
      if (!detail) throw notFound("Invoice");
      return detail;
    },
  );

  app.get(
    "/invoices/:id/document",
    {
      schema: {
        ...secured,
        summary: "Download the original document",
        params: IdParamsSchema,
        produces: ["application/pdf", "application/xml", "image/png", "image/jpeg"],
      },
    },
    async (request, reply) => {
      const { tenantId } = principalOf(request);
      const [row] = await withTenant(db, tenantId, (tx) =>
        tx
          .select({
            key: invoices.documentKey,
            mime: invoices.documentMime,
            name: invoices.documentName,
          })
          .from(invoices)
          .where(eq(invoices.id, request.params.id))
          .limit(1),
      );
      if (!row) throw notFound("Invoice");
      const data = await blobs.get(row.key);
      if (!data) throw notFound("Document");
      const ascii = row.name.replace(/[^\w.-]/g, "_");
      return reply
        .header("content-type", row.mime)
        .header(
          "content-disposition",
          `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(row.name)}`,
        )
        .header("cache-control", "private, no-store")
        .send(data);
    },
  );
};
