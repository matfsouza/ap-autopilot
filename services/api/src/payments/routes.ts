import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { principalOf, requireRole } from "../auth/plugin.js";
import { IdParamsSchema, InvoiceStatusSchema } from "../invoices/schemas.js";
import { problemResponses } from "../problem.js";
import type { PaymentRetryService } from "./service.js";

const RetryResultSchema = z
  .object({ id: z.uuid(), status: InvoiceStatusSchema })
  .meta({ id: "PaymentRetry" });

export const paymentRoutes: FastifyPluginAsyncZod<{ retries: PaymentRetryService }> = async (
  app,
  { retries },
) => {
  app.post(
    "/invoices/:id/payment/retry",
    {
      preHandler: requireRole("manager", "director"),
      schema: {
        security: [{ session: [] }],
        tags: ["payments"],
        summary: "Send a failed payment again, within your limit",
        description:
          "Only for an invoice in `payment_failed`. The person who registered the invoice or last changed the supplier's bank details cannot do it. The new attempt gets a new provider reference, so it can never be mistaken for the failed one.",
        params: IdParamsSchema,
        response: { 200: RetryResultSchema, ...problemResponses },
      },
    },
    async (request) => {
      const p = principalOf(request);
      return retries.retry({
        tenantId: p.tenantId,
        userId: p.userId,
        invoiceId: request.params.id,
      });
    },
  );
};
