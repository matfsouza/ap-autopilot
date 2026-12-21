import { z } from "zod";
import { FakePaymentProvider } from "./fake.js";
import type { PaymentProvider } from "./provider.js";
import { StarkBankPaymentProvider } from "./starkbank.js";

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === "" ? undefined : v));

/** Shared by the worker and the API, which both need to know which provider is in use. */
export const paymentEnv = {
  PAYMENT_PROVIDER: z.enum(["fake", "starkbank"]).default("fake"),
  STARKBANK_PROJECT_ID: optional,
  STARKBANK_PRIVATE_KEY: optional,
  STARKBANK_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  FAKE_PAYMENTS_WEBHOOK_SECRET: optional,
};

export const PaymentEnvSchema = z.object(paymentEnv);
export type PaymentEnv = z.output<typeof PaymentEnvSchema>;

export function checkPaymentEnv(env: PaymentEnv, ctx: z.RefinementCtx) {
  if (env.PAYMENT_PROVIDER !== "starkbank") return;
  for (const name of ["STARKBANK_PROJECT_ID", "STARKBANK_PRIVATE_KEY"] as const) {
    if (!env[name]) {
      ctx.addIssue({
        code: "custom",
        path: [name],
        message: "required with PAYMENT_PROVIDER=starkbank",
      });
    }
  }
}

/** .env files keep a PEM on one line with literal \n; turn those back into line breaks. */
const pem = (value: string) => value.replaceAll("\\n", "\n");

/**
 * Without credentials the Stark Bank provider can still verify webhooks, which is all the API
 * does with it; only the worker, which sends payments, holds the private key.
 */
export function paymentProviderFor(
  env: PaymentEnv,
  options: { fetch?: typeof fetch; now?: () => Date } = {},
): PaymentProvider {
  if (env.PAYMENT_PROVIDER === "starkbank") {
    return new StarkBankPaymentProvider({
      environment: env.STARKBANK_ENVIRONMENT,
      ...(env.STARKBANK_PROJECT_ID && env.STARKBANK_PRIVATE_KEY
        ? {
            credentials: {
              projectId: env.STARKBANK_PROJECT_ID,
              privateKey: pem(env.STARKBANK_PRIVATE_KEY),
            },
          }
        : {}),
      ...options,
    });
  }
  return new FakePaymentProvider({
    webhookSecret: env.FAKE_PAYMENTS_WEBHOOK_SECRET,
    ...(options.now ? { now: options.now } : {}),
  });
}
