import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { WorkerConfigSchema } from "../config.js";
import {
  FAKE_FAILURE_REASON,
  FAKE_SIGNATURE_HEADER,
  FakePaymentProvider,
  fakePaymentId,
} from "./fake.js";
import { paymentProviderFor } from "./factory.js";
import {
  InvalidWebhookSignatureError,
  PaymentRejectedError,
  type PaymentOrder,
} from "./provider.js";
import { StarkBankPaymentProvider } from "./starkbank.js";

const now = () => new Date("2026-12-21T13:00:00Z");
const order = (amountCentavos: number, reference = "pay-i-1"): PaymentOrder => ({
  reference,
  amountCentavos,
  description: "NF 1",
  payee: { name: "Papelaria", taxId: "11222333000181" },
  instruction: { kind: "transfer", bankCode: "341", branch: "0912", account: "48213-7" },
});
const handle = (amountCentavos: number, reference = "pay-i-1") => ({
  providerPaymentId: fakePaymentId(reference),
  method: "ted" as const,
  reference,
  amountCentavos,
});

describe("FakePaymentProvider", () => {
  it("accepts an order as processing and settles it as paid", async () => {
    const fake = new FakePaymentProvider({ now });
    expect(await fake.submit(order(10_000))).toEqual({
      providerPaymentId: fakePaymentId("pay-i-1"),
      method: "ted",
      state: { status: "processing" },
    });
    expect(await fake.status(handle(10_000))).toEqual({
      status: "paid",
      paidAt: "2026-12-21T13:00:00.000Z",
    });
  });

  it("fails every amount that ends in 13 centavos, so the failure path can be shown", async () => {
    const fake = new FakePaymentProvider({ now });
    expect(await fake.status(handle(1_013))).toEqual({
      status: "failed",
      reason: FAKE_FAILURE_REASON,
    });
    expect(FakePaymentProvider.outcomeFor(1_013)).toBe("failed");
    expect(FakePaymentProvider.outcomeFor(1_014)).toBe("paid");
  });

  it("gives the same id for the same reference and sends it once", async () => {
    const fake = new FakePaymentProvider({ now });
    const first = await fake.submit(order(10_000));
    const again = await fake.submit(order(10_000));
    expect(again).toEqual(first);
    expect(fake.submitted).toHaveLength(1);
    expect((await fake.submit(order(10_000, "pay-i-2"))).providerPaymentId).not.toBe(
      first.providerPaymentId,
    );
  });

  it("pays a boleto when the invoice has one and Pix when the bank is an ISPB", async () => {
    const fake = new FakePaymentProvider();
    const boleto = await fake.submit({
      ...order(500, "b"),
      instruction: { kind: "boleto", linhaDigitavel: "34191.09107 05447.947309" },
    });
    expect(boleto.method).toBe("boleto");
    const pix = await fake.submit({
      ...order(500, "p"),
      instruction: { kind: "transfer", bankCode: "20018183", branch: "1", account: "1-1" },
    });
    expect(pix.method).toBe("pix");
  });

  it("rejects orders a bank would refuse", async () => {
    const fake = new FakePaymentProvider();
    await expect(fake.submit(order(0))).rejects.toBeInstanceOf(PaymentRejectedError);
    await expect(
      fake.submit({ ...order(1, "x"), instruction: { kind: "boleto", linhaDigitavel: " " } }),
    ).rejects.toBeInstanceOf(PaymentRejectedError);
    await expect(fake.status({ ...handle(1), providerPaymentId: "fake_other" })).rejects.toThrow(
      PaymentRejectedError,
    );
  });

  it("reads the webhooks it signs and refuses anything else", async () => {
    const fake = new FakePaymentProvider({ webhookSecret: "s3cret" });
    const hook = fake.webhook({ id: "evt_1", paymentId: "fake_1", status: "paid" });
    expect(await fake.parseWebhook(hook.body, hook.headers)).toEqual({
      eventId: "evt_1",
      providerPaymentId: "fake_1",
      status: "paid",
    });
    const tampered = hook.body.replace("paid", "failed");
    await expect(fake.parseWebhook(tampered, hook.headers)).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
    await expect(fake.parseWebhook(hook.body, {})).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
    const other = new FakePaymentProvider({ webhookSecret: "another" });
    await expect(other.parseWebhook(hook.body, hook.headers)).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });

  it("accepts no webhook at all when it has no secret", async () => {
    const fake = new FakePaymentProvider();
    await expect(
      fake.parseWebhook("{}", { [FAKE_SIGNATURE_HEADER]: "anything" }),
    ).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
    expect(() => fake.webhook({ id: "e", paymentId: "p", status: "paid" })).toThrow(/secret/);
  });
});

describe("payment provider configuration", () => {
  const base = { DATABASE_URL: "postgres://ap:x@localhost:5432/ap" };

  it("uses the fake provider unless told otherwise", () => {
    const config = WorkerConfigSchema.parse(base);
    expect(config.PAYMENT_PROVIDER).toBe("fake");
    expect(paymentProviderFor(config)).toBeInstanceOf(FakePaymentProvider);
  });

  it("needs a project id and a private key for Stark Bank, and defaults to the sandbox", () => {
    const missing = WorkerConfigSchema.safeParse({ ...base, PAYMENT_PROVIDER: "starkbank" });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      "STARKBANK_PRIVATE_KEY",
      "STARKBANK_PROJECT_ID",
    ]);
    const config = WorkerConfigSchema.parse({
      ...base,
      PAYMENT_PROVIDER: "starkbank",
      STARKBANK_PROJECT_ID: "1",
      STARKBANK_PRIVATE_KEY:
        "-----BEGIN EC PRIVATE KEY-----\\nnot-a-real-key\\n-----END EC PRIVATE KEY-----",
    });
    expect(config.STARKBANK_ENVIRONMENT).toBe("sandbox");
  });

  it("refuses an environment that is neither sandbox nor production", () => {
    expect(WorkerConfigSchema.safeParse({ ...base, STARKBANK_ENVIRONMENT: "prod" }).success).toBe(
      false,
    );
  });

  it("reads a PEM kept on one line with escaped line breaks, as .env files do", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
    const oneLine = privateKey
      .export({ type: "sec1", format: "pem" })
      .toString()
      .trim()
      .replaceAll("\n", "\\n");
    expect(oneLine).not.toContain("\n");
    const provider = paymentProviderFor({
      PAYMENT_PROVIDER: "starkbank",
      STARKBANK_ENVIRONMENT: "sandbox",
      STARKBANK_PROJECT_ID: "1",
      STARKBANK_PRIVATE_KEY: oneLine,
      FAKE_PAYMENTS_WEBHOOK_SECRET: undefined,
    });
    expect(provider.name).toBe("starkbank");
  });

  it("builds a webhook-only Stark Bank provider when no key is given", () => {
    const provider = paymentProviderFor({
      PAYMENT_PROVIDER: "starkbank",
      STARKBANK_ENVIRONMENT: "sandbox",
      STARKBANK_PROJECT_ID: undefined,
      STARKBANK_PRIVATE_KEY: undefined,
      FAKE_PAYMENTS_WEBHOOK_SECRET: undefined,
    });
    expect(provider).toBeInstanceOf(StarkBankPaymentProvider);
  });
});
