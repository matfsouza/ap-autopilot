export type PaymentMethod = "boleto" | "pix" | "ted";

export interface Payee {
  name: string;
  /** CNPJ or CPF, digits only. */
  taxId: string;
}

export type PaymentInstruction =
  | { kind: "boleto"; linhaDigitavel: string }
  | { kind: "transfer"; bankCode: string; branch: string; account: string };

export interface PaymentOrder {
  /** Unique per attempt. Sent to the provider as its idempotency key, so a retry finds the first try. */
  reference: string;
  amountCentavos: number;
  description: string;
  payee: Payee;
  instruction: PaymentInstruction;
}

export type PaymentState =
  | { status: "processing" }
  | { status: "paid"; paidAt: string }
  | { status: "failed"; reason: string };

export interface SubmittedPayment {
  providerPaymentId: string;
  method: PaymentMethod;
  state: PaymentState;
}

export interface PaymentHandle {
  providerPaymentId: string;
  method: PaymentMethod;
  reference: string;
  amountCentavos: number;
}

export interface PaymentEvent {
  eventId: string;
  providerPaymentId: string;
  status: PaymentState["status"];
}

export type WebhookHeaders = Record<string, string | string[] | undefined>;

export interface PaymentProvider {
  readonly name: "fake" | "starkbank";
  /** How long the workflow waits for a webhook before it asks the provider itself. */
  readonly pollAfterMs: number;
  submit(order: PaymentOrder): Promise<SubmittedPayment>;
  status(payment: PaymentHandle): Promise<PaymentState>;
  /** Verifies the signature first; null for events that are not about a payment we send. */
  parseWebhook(rawBody: string, headers: WebhookHeaders): Promise<PaymentEvent | null>;
}

/** The provider refused the order. Sending the same order again will not help. */
export class PaymentRejectedError extends Error {
  override name = "PaymentRejectedError";
}

export class InvalidWebhookSignatureError extends Error {
  override name = "InvalidWebhookSignatureError";
  constructor(message = "Webhook signature is missing or invalid") {
    super(message);
  }
}

export function header(headers: WebhookHeaders, name: string): string | undefined {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Stark Bank and most banks read a 3-digit COMPE code as TED and an 8-digit ISPB as Pix. */
export function transferRail(bankCode: string): PaymentMethod {
  return /^\d{8}$/.test(bankCode) ? "pix" : "ted";
}

export function methodOf(instruction: PaymentInstruction): PaymentMethod {
  return instruction.kind === "boleto" ? "boleto" : transferRail(instruction.bankCode);
}
