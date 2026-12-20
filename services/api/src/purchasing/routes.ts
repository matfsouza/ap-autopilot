import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { principalOf, requireAuth, requireRole } from "../auth/plugin.js";
import { IdParamsSchema } from "../invoices/schemas.js";
import { problemResponses } from "../problem.js";
import type { PurchaseOrderService } from "./orders.js";
import {
  BankDetailsSchema,
  CreatePurchaseOrderSchema,
  CreateReceiptSchema,
  CreateSupplierSchema,
  ListQuerySchema,
  PurchaseOrderListQuerySchema,
  PurchaseOrderListSchema,
  PurchaseOrderSchema,
  ReceiptSchema,
  SupplierListSchema,
  SupplierSchema,
} from "./schemas.js";
import type { SupplierService } from "./suppliers.js";

interface Options {
  suppliers: SupplierService;
  orders: PurchaseOrderService;
}

const tags = (tag: string) => ({ security: [{ session: [] }], tags: [tag] });

export const purchasingRoutes: FastifyPluginAsyncZod<Options> = async (
  app,
  { suppliers, orders },
) => {
  app.addHook("preHandler", requireAuth);

  app.get(
    "/suppliers",
    {
      schema: {
        ...tags("suppliers"),
        summary: "List suppliers, newest first; `q` matches name or CNPJ digits",
        querystring: ListQuerySchema,
        response: { 200: SupplierListSchema, ...problemResponses },
      },
    },
    async (request) => suppliers.list(principalOf(request).tenantId, request.query),
  );

  app.post(
    "/suppliers",
    {
      schema: {
        ...tags("suppliers"),
        summary: "Register a supplier",
        body: CreateSupplierSchema,
        response: { 201: SupplierSchema, ...problemResponses },
      },
    },
    async (request, reply) => {
      const { tenantId, userId } = principalOf(request);
      return reply.code(201).send(await suppliers.create(tenantId, userId, request.body));
    },
  );

  app.put(
    "/suppliers/:id/bank-details",
    {
      preHandler: requireRole("manager", "director"),
      schema: {
        ...tags("suppliers"),
        summary: "Replace where a supplier is paid",
        description:
          "Recorded in the audit log with who made the change. That person can no longer approve this supplier's invoices.",
        params: IdParamsSchema,
        body: BankDetailsSchema,
        response: { 200: SupplierSchema, ...problemResponses },
      },
    },
    async (request) => {
      const { tenantId, userId } = principalOf(request);
      return suppliers.changeBankDetails(tenantId, userId, request.params.id, request.body);
    },
  );

  app.get(
    "/purchase-orders",
    {
      schema: {
        ...tags("purchasing"),
        summary: "List purchase orders with received quantities per line",
        querystring: PurchaseOrderListQuerySchema,
        response: { 200: PurchaseOrderListSchema, ...problemResponses },
      },
    },
    async (request) => orders.list(principalOf(request).tenantId, request.query),
  );

  app.post(
    "/purchase-orders",
    {
      preHandler: requireRole("manager", "director"),
      schema: {
        ...tags("purchasing"),
        summary: "Create a purchase order; the total is computed from the lines",
        body: CreatePurchaseOrderSchema,
        response: { 201: PurchaseOrderSchema, ...problemResponses },
      },
    },
    async (request, reply) => {
      const { tenantId, userId } = principalOf(request);
      return reply.code(201).send(await orders.create(tenantId, userId, request.body));
    },
  );

  app.post(
    "/purchase-orders/:id/receipts",
    {
      schema: {
        ...tags("purchasing"),
        summary: "Record goods received against a purchase order",
        description: "A line can never be received beyond the quantity ordered.",
        params: IdParamsSchema,
        body: CreateReceiptSchema,
        response: { 201: ReceiptSchema, ...problemResponses },
      },
    },
    async (request, reply) => {
      const { tenantId, userId } = principalOf(request);
      return reply
        .code(201)
        .send(await orders.receive(tenantId, userId, request.params.id, request.body));
    },
  );
};
