import { invoices, paymentEvents, payments, withSystem, withTenant, type Database } from "@ap/db";
import {
  InvalidWebhookSignatureError,
  type PaymentProvider,
  type WebhookHeaders,
} from "@ap/workflows";
import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { badRequest, ProblemSchema, unauthorized } from "../problem.js";
import type { InvoiceWorkflowGateway } from "../workflows/gateway.js";

export type WebhookOutcome = "recorded" | "duplicate" | "ignored";

const WebhookAnswerSchema = z
  .object({ outcome: z.enum(["recorded", "duplicate", "ignored"]) })
  .meta({ id: "PaymentWebhookAnswer" });

/**
 * Verifies, dedupes and hands the event to the invoice's workflow. The event is recorded and
 * the workflow signalled in one transaction: if the signal fails nothing is stored, the
 * provider gets a 5xx and delivers again. A second delivery of a stored event changes nothing.
 */
export class PaymentWebhookService {
  constructor(
    private readonly db: Database,
    private readonly provider: PaymentProvider,
    private readonly workflows: InvoiceWorkflowGateway,
  ) {}

  async receive(rawBody: string, headers: WebhookHeaders): Promise<WebhookOutcome> {
    const event = await this.provider.parseWebhook(rawBody, headers);
    if (!event) return "ignored";

    // The tenant is not known until the payment is found, as with Slack users.
    const [payment] = await withSystem(this.db, (tx) =>
      tx
        .select({
          id: payments.id,
          tenantId: payments.tenantId,
          workflowId: invoices.workflowId,
        })
        .from(payments)
        .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
        .where(
          and(
            eq(payments.provider, this.provider.name),
            eq(payments.providerPaymentId, event.providerPaymentId),
          ),
        ),
    );
    if (!payment) return "ignored";

    return withTenant(this.db, payment.tenantId, async (tx) => {
      const inserted = await tx
        .insert(paymentEvents)
        .values({
          tenantId: payment.tenantId,
          paymentId: payment.id,
          provider: this.provider.name,
          providerEventId: event.eventId,
          providerPaymentId: event.providerPaymentId,
          status: event.status,
        })
        .onConflictDoNothing({ target: [paymentEvents.provider, paymentEvents.providerEventId] })
        .returning({ id: paymentEvents.id });
      if (inserted.length === 0) return "duplicate";
      if (event.status !== "processing") {
        await this.workflows.paymentUpdated(payment.workflowId, event.eventId);
      }
      return "recorded";
    });
  }
}

export const paymentWebhookRoutes: FastifyPluginAsync<{ webhooks: PaymentWebhookService }> = async (
  app,
  { webhooks },
) => {
  // The signature covers the exact bytes, so the body must reach the parser untouched.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string", bodyLimit: 256 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.post(
    "/integrations/payments/webhook",
    {
      config: { skipOriginCheck: true },
      schema: {
        tags: ["integrations"],
        summary: "Payment provider events (signed by the provider; replays are ignored)",
        description:
          "Stark Bank sends `Digital-Signature` (ECDSA over the raw body, checked against its public key); the fake provider sends `X-Fake-Signature` (HMAC-SHA256). Unsigned or badly signed requests get 401. Each provider event id is stored once, so a redelivered event answers `duplicate` and changes nothing.",
        response: { 200: WebhookAnswerSchema, 400: ProblemSchema, 401: ProblemSchema },
      },
    },
    async (request) => {
      const rawBody = typeof request.body === "string" ? request.body : "";
      try {
        return { outcome: await webhooks.receive(rawBody, request.headers) };
      } catch (error) {
        if (error instanceof InvalidWebhookSignatureError) throw unauthorized(error.message);
        if (error instanceof SyntaxError || error instanceof z.ZodError) {
          throw badRequest("The event body is not one we understand");
        }
        throw error;
      }
    },
  );
};
