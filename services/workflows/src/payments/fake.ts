import { createHash, createHmac, timingSafeEqual } from "node:crypto";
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

/** Any amount ending in 13 centavos fails, so the failure path can be shown on purpose. */
export const FAKE_FAILING_CENTAVOS = 13;
export const FAKE_FAILURE_REASON = "Destination account is closed (simulated failure)";
export const FAKE_SIGNATURE_HEADER = "x-fake-signature";

const FakeEvent = z.object({
  id: z.string().min(1).max(100),
  paymentId: z.string().min(1).max(100),
  status: z.enum(["processing", "paid", "failed"]),
});

const willFail = (amountCentavos: number) => amountCentavos % 100 === FAKE_FAILING_CENTAVOS;

/**
 * Moves no money and opens no socket. Every answer follows from the order, so tests, local
 * development and the demo see the same thing every time. Webhooks are HMAC-signed with a
 * local secret and go through the same endpoint and settlement code as the real provider.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = "fake";
  readonly submitted: PaymentOrder[] = [];
  readonly #known = new Map<string, SubmittedPayment>();

  constructor(
    private readonly options: {
      now?: () => Date;
      webhookSecret?: string | undefined;
      pollAfterMs?: number;
    } = {},
  ) {}

  get pollAfterMs() {
    return this.options.pollAfterMs ?? 15_000;
  }

  async submit(order: PaymentOrder): Promise<SubmittedPayment> {
    const known = this.#known.get(order.reference);
    if (known) return known;
    if (!Number.isSafeInteger(order.amountCentavos) || order.amountCentavos <= 0) {
      throw new PaymentRejectedError("Amount must be a positive number of centavos");
    }
    if (order.instruction.kind === "boleto" && order.instruction.linhaDigitavel.trim() === "") {
      throw new PaymentRejectedError("Boleto has no linha digitável");
    }
    this.submitted.push(order);
    const payment: SubmittedPayment = {
      providerPaymentId: fakePaymentId(order.reference),
      method: methodOf(order.instruction),
      state: { status: "processing" },
    };
    this.#known.set(order.reference, payment);
    return payment;
  }

  async status(payment: PaymentHandle): Promise<PaymentState> {
    if (payment.providerPaymentId !== fakePaymentId(payment.reference)) {
      throw new PaymentRejectedError(`Unknown fake payment ${payment.providerPaymentId}`);
    }
    if (willFail(payment.amountCentavos)) return { status: "failed", reason: FAKE_FAILURE_REASON };
    return { status: "paid", paidAt: (this.options.now?.() ?? new Date()).toISOString() };
  }

  async parseWebhook(rawBody: string, headers: WebhookHeaders): Promise<PaymentEvent | null> {
    const secret = this.options.webhookSecret;
    const signature = header(headers, FAKE_SIGNATURE_HEADER);
    if (!secret || !signature || !safeEqual(sign(secret, rawBody), signature)) {
      throw new InvalidWebhookSignatureError();
    }
    const event = FakeEvent.parse(JSON.parse(rawBody));
    return { eventId: event.id, providerPaymentId: event.paymentId, status: event.status };
  }

  /** Builds a signed webhook the way a provider would send it. Used by tests and demos. */
  webhook(event: z.input<typeof FakeEvent>) {
    const secret = this.options.webhookSecret;
    if (!secret) throw new Error("the fake provider has no webhook secret");
    const body = JSON.stringify(event);
    return { body, headers: { [FAKE_SIGNATURE_HEADER]: sign(secret, body) } };
  }

  /** What the provider would report for an order of this amount. */
  static outcomeFor(amountCentavos: number): "paid" | "failed" {
    return willFail(amountCentavos) ? "failed" : "paid";
  }
}

export const fakePaymentId = (reference: string) =>
  `fake_${createHash("sha256").update(reference).digest("hex").slice(0, 20)}`;

const sign = (secret: string, body: string) =>
  createHmac("sha256", secret).update(body).digest("hex");

function safeEqual(expected: string, actual: string) {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}
