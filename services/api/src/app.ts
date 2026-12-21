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
import { authPlugin } from "./auth/plugin.js";
import { SessionService } from "./auth/sessions.js";
import { TokenService } from "./auth/tokens.js";
import type { AppDeps } from "./deps.js";
import { loggerOptions } from "./logger.js";
import { registerErrorHandling } from "./plugins/error-handler.js";
import { registerSecurity } from "./plugins/security.js";
import { ApprovalService } from "./approvals/service.js";
import { approvalRoutes } from "./approvals/routes.js";
import { PaymentWebhookService, paymentWebhookRoutes } from "./integrations/payments.js";
import { slackRoutes } from "./integrations/slack.js";
import { paymentRoutes } from "./payments/routes.js";
import { PaymentRetryService } from "./payments/service.js";
import { CorrectionService } from "./invoices/corrections.js";
import { InvoiceIntake } from "./invoices/intake.js";
import { auditRoutes } from "./audit/routes.js";
import { demoRoutes } from "./demo/routes.js";
import { AuditTamperer } from "./demo/tamper.js";
import { InvoiceEventHub } from "./events/hub.js";
import { eventRoutes } from "./events/routes.js";
import { invoiceRoutes } from "./invoices/routes.js";
import { metricsRoutes } from "./metrics/routes.js";
import { PurchaseOrderService } from "./purchasing/orders.js";
import { purchasingRoutes } from "./purchasing/routes.js";
import { SupplierService } from "./purchasing/suppliers.js";
import { reconciliationRoutes } from "./reconciliation/routes.js";
import { ReconciliationService } from "./reconciliation/service.js";
import { authRoutes } from "./routes/auth.js";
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

  const { config, db } = deps;
  const tokens = new TokenService(
    config.auth.jwtSecret,
    config.auth.accessTokenTtlSeconds,
    deps.now,
  );
  const sessions = new SessionService(db.db, tokens, config.auth.refreshTokenTtlSeconds, deps.now);

  await registerSecurity(app, config);
  await app.register(authPlugin, { tokens });
  await app.register(healthRoutes, { readiness: deps.readiness });

  await app.register(
    async (api) => {
      api.get("/openapi.json", { schema: { hide: true } }, async () => api.swagger());
      await api.register(authRoutes, { db: db.db, sessions, config });
      await api.register(invoiceRoutes, {
        db: db.db,
        blobs: deps.blobs,
        intake: new InvoiceIntake(db.db, deps.blobs, deps.workflows, deps.now),
        maxUploadBytes: config.maxUploadBytes,
      });
      const approvals = new ApprovalService(db.db, deps.workflows);
      await api.register(approvalRoutes, {
        approvals,
        corrections: new CorrectionService(db.db, deps.workflows, deps.now),
      });
      await api.register(auditRoutes, { db: db.db });
      const reconciliation = new ReconciliationService(db.db, deps.workflows, deps.now, app.log);
      if (config.demoMode) {
        await api.register(demoRoutes, { tamperer: new AuditTamperer(db.db), reconciliation });
      }
      await api.register(reconciliationRoutes, {
        reconciliation,
        maxUploadBytes: config.maxUploadBytes,
      });
      await api.register(purchasingRoutes, {
        suppliers: new SupplierService(db.db, deps.now),
        orders: new PurchaseOrderService(db.db, deps.now),
      });
      await api.register(metricsRoutes, { db: db.db, now: deps.now });
      await api.register(eventRoutes, {
        hub: new InvoiceEventHub(
          { listen: (channel, onMessage) => db.sql.listen(channel, onMessage) },
          app.log,
        ),
        maxStreamMs: deps.streams?.maxStreamMs ?? config.auth.accessTokenTtlSeconds * 1000,
        heartbeatMs: deps.streams?.heartbeatMs ?? 20_000,
      });
      await api.register(paymentRoutes, {
        retries: new PaymentRetryService(db.db, deps.workflows),
      });
      await api.register(paymentWebhookRoutes, {
        webhooks: new PaymentWebhookService(db.db, deps.payments, deps.workflows),
      });
      await api.register(slackRoutes, {
        db: db.db,
        approvals,
        signingSecret: config.slack.signingSecret,
        now: deps.now,
      });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
