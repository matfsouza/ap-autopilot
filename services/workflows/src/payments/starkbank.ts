import { z } from "zod";
import {
  header,
  InvalidWebhookSignatureError,
  methodOf,
  PaymentRejectedError,
  type PaymentEvent,
  type PaymentHandle,
  type PaymentOrder,
  type PaymentProvider,
  type PaymentState,
  type SubmittedPayment,
  type WebhookHeaders,
} from "./provider.js";
import { StarkBankClient, StarkInputError, type StarkClientOptions } from "./stark-client.js";

const Entity = z.object({
  id: z.string(),
  status: z.string(),
  amount: z.number().int(),
  tags: z.array(z.string()).default([]),
  updated: z.string().optional(),
});
type Entity = z.infer<typeof Entity>;

const LogErrors = z
  .array(z.union([z.string(), z.object({ message: z.string() }).loose()]))
  .default([]);

const Log = z.object({ id: z.string(), type: z.string(), errors: LogErrors });

const Event = z.object({
  event: z.object({
    id: z.string(),
    subscription: z.string(),
    log: z
      .object({
        transfer: Entity.optional(),
        payment: Entity.optional(),
      })
      .loose(),
  }),
});

/** Transfers are Pix or TED; boleto payments are their own resource with their own webhook. */
const RESOURCE = {
  transfer: { path: "/v2/transfer", list: "transfers", one: "transfer", idsParam: "transferIds" },
  boleto: {
    path: "/v2/boleto-payment",
    list: "payments",
    one: "payment",
    idsParam: "paymentIds",
  },
} as const;
type Resource = keyof typeof RESOURCE;

const resourceOf = (method: PaymentHandle["method"]): Resource =>
  method === "boleto" ? "boleto" : "transfer";

/** Statuses from the Transfer and Boleto Payment docs: created, processing, confirmed, success, failed, canceled. */
function stateOf(entity: Entity, reason?: string): PaymentState {
  if (entity.status === "success")
    return { status: "paid", paidAt: entity.updated ?? new Date().toISOString() };
  if (entity.status === "failed" || entity.status === "canceled") {
    return { status: "failed", reason: reason ?? `Stark Bank marked the payment ${entity.status}` };
  }
  return { status: "processing" };
}

/** Tags are stored lowercase by Stark Bank, so the reference is lowercased before it is sent. */
const tagOf = (reference: string) => reference.toLowerCase();

export class StarkBankPaymentProvider implements PaymentProvider {
  readonly name = "starkbank";
  readonly pollAfterMs = 30 * 60 * 1000;
  readonly #client: StarkBankClient;

  constructor(options: StarkClientOptions | StarkBankClient) {
    this.#client = options instanceof StarkBankClient ? options : new StarkBankClient(options);
  }

  /**
   * Never pays twice. Transfers carry the reference as externalId, which Stark Bank refuses to
   * reuse. Boleto payments have no externalId, so every attempt first looks for an earlier one
   * tagged with the same reference, and a refused request is checked the same way before it is
   * reported as a rejection.
   */
  async submit(order: PaymentOrder): Promise<SubmittedPayment> {
    const resource: Resource = order.instruction.kind === "boleto" ? "boleto" : "transfer";
    const method = methodOf(order.instruction);
    const found = await this.#findByReference(resource, order.reference);
    if (found) return { providerPaymentId: found.id, method, state: stateOf(found) };

    const { path, list } = RESOURCE[resource];
    const Created = z.object({ [list]: z.array(Entity).min(1) });
    try {
      const created = await this.#client.post(path, Created, { [list]: [this.#body(order)] });
      const entity = (created[list] as Entity[])[0] as Entity;
      return { providerPaymentId: entity.id, method, state: stateOf(entity) };
    } catch (error) {
      if (!(error instanceof StarkInputError)) throw error;
      const existing = await this.#findByReference(resource, order.reference);
      if (existing) return { providerPaymentId: existing.id, method, state: stateOf(existing) };
      throw new PaymentRejectedError(error.message);
    }
  }

  async status(payment: PaymentHandle): Promise<PaymentState> {
    const resource = resourceOf(payment.method);
    const { path, one } = RESOURCE[resource];
    const body = await this.#client.get(
      `${path}/${encodeURIComponent(payment.providerPaymentId)}`,
      z.object({ [one]: Entity }),
    );
    const entity = body[one] as Entity;
    const state = stateOf(entity);
    if (state.status !== "failed") return state;
    return stateOf(entity, await this.#failureReason(resource, entity.id));
  }

  async parseWebhook(rawBody: string, headers: WebhookHeaders): Promise<PaymentEvent | null> {
    const signature = header(headers, "digital-signature");
    if (!signature || !(await this.#client.verify(rawBody, signature))) {
      throw new InvalidWebhookSignatureError();
    }
    const { event } = Event.parse(JSON.parse(rawBody));
    const entity =
      event.subscription === "transfer"
        ? event.log.transfer
        : event.subscription === "boleto-payment"
          ? event.log.payment
          : undefined;
    if (!entity) return null;
    return { eventId: event.id, providerPaymentId: entity.id, status: stateOf(entity).status };
  }

  #body(order: PaymentOrder) {
    const tags = [tagOf(order.reference)];
    if (order.instruction.kind === "boleto") {
      return {
        line: order.instruction.linhaDigitavel,
        taxId: order.payee.taxId,
        amount: order.amountCentavos,
        description: order.description.padEnd(10, "."),
        tags,
      };
    }
    return {
      amount: order.amountCentavos,
      name: order.payee.name,
      taxId: order.payee.taxId,
      bankCode: order.instruction.bankCode,
      branchCode: order.instruction.branch,
      accountNumber: order.instruction.account,
      externalId: order.reference,
      description: order.description,
      tags,
    };
  }

  async #findByReference(resource: Resource, reference: string): Promise<Entity | undefined> {
    const { path, list } = RESOURCE[resource];
    const body = await this.#client.get(path, z.object({ [list]: z.array(Entity) }), {
      tags: tagOf(reference),
      limit: 10,
    });
    const found = (body[list] as Entity[]).filter((e) => e.tags.includes(tagOf(reference)));
    return found.find((e) => e.status !== "canceled" && e.status !== "failed") ?? found[0];
  }

  async #failureReason(resource: Resource, id: string): Promise<string | undefined> {
    const { path, idsParam } = RESOURCE[resource];
    const body = await this.#client
      .get(`${path}/log`, z.object({ logs: z.array(Log) }), {
        [idsParam]: id,
        types: "failed",
        limit: 1,
      })
      .catch(() => ({ logs: [] }));
    const messages = (body.logs[0]?.errors ?? []).map((e) =>
      typeof e === "string" ? e : e.message,
    );
    return messages.length > 0 ? messages.join("; ") : undefined;
  }
}
