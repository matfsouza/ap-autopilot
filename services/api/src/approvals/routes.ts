import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { principalOf, requireAuth, requireRole } from "../auth/plugin.js";
import {
  CorrectionBodySchema,
  CorrectionResultSchema,
  type CorrectionService,
} from "../invoices/corrections.js";
import { IdParamsSchema, InvoiceStatusSchema } from "../invoices/schemas.js";
import { problemResponses } from "../problem.js";
import type { ApprovalService } from "./service.js";

const DecisionSchema = z
  .object({
    id: z.uuid(),
    status: InvoiceStatusSchema,
    outcome: z.enum(["approved", "rejected", "waiting_second_approval"]),
  })
  .meta({ id: "ApprovalDecision" });

const secured = { security: [{ session: [] }], tags: ["approvals"] };

export const approvalRoutes: FastifyPluginAsyncZod<{
  approvals: ApprovalService;
  corrections: CorrectionService;
}> = async (app, { approvals, corrections }) => {
  app.post(
    "/invoices/:id/approve",
    {
      preHandler: requireRole("manager", "director"),
      schema: {
        ...secured,
        summary: "Approve within your limit; you cannot approve what you registered",
        params: IdParamsSchema,
        body: z.object({ comment: z.string().trim().max(500).optional() }).default({}),
        response: { 200: DecisionSchema, ...problemResponses },
      },
    },
    async (request) => {
      const p = principalOf(request);
      return approvals.decide({
        tenantId: p.tenantId,
        userId: p.userId,
        invoiceId: request.params.id,
        action: "approve",
        comment: request.body.comment ?? null,
      });
    },
  );

  app.post(
    "/invoices/:id/reject",
    {
      preHandler: requireRole("manager", "director"),
      schema: {
        ...secured,
        summary: "Reject with a reason",
        params: IdParamsSchema,
        body: z.object({ reason: z.string().trim().min(3).max(500) }),
        response: { 200: DecisionSchema, ...problemResponses },
      },
    },
    async (request) => {
      const p = principalOf(request);
      return approvals.decide({
        tenantId: p.tenantId,
        userId: p.userId,
        invoiceId: request.params.id,
        action: "reject",
        comment: request.body.reason,
      });
    },
  );

  app.patch(
    "/invoices/:id/fields",
    {
      preHandler: requireAuth,
      schema: {
        ...secured,
        tags: ["invoices"],
        summary: "Correct one extracted field; the correction becomes an eval case",
        params: IdParamsSchema,
        body: CorrectionBodySchema,
        response: { 200: CorrectionResultSchema, ...problemResponses },
      },
    },
    async (request) => {
      const p = principalOf(request);
      return corrections.correct({
        tenantId: p.tenantId,
        userId: p.userId,
        invoiceId: request.params.id,
        field: request.body.field,
        value: request.body.value,
      });
    },
  );
};
