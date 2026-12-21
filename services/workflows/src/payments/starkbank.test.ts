import { generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  InvalidWebhookSignatureError,
  PaymentRejectedError,
  type PaymentOrder,
} from "./provider.js";
import { StarkBankClient, StarkInputError, StarkUnavailableError } from "./stark-client.js";
import { StarkBankPaymentProvider } from "./starkbank.js";
import * as recorded from "./testdata/starkbank.js";

const ours = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
const stark = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
const privatePem = (key: KeyObject) => key.export({ type: "sec1", format: "pem" }).toString();
const publicPem = (key: KeyObject) => key.export({ type: "spki", format: "pem" }).toString();

interface Call {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: string;
}

type Route = (call: Call) => { status: number; body: unknown } | undefined;

/** A stand-in for fetch that answers from recorded bodies and never touches the network. */
function fakeFetch(...routes: Route[]) {
  const calls: Call[] = [];
  const fetchFn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? "GET",
      url: new URL(String(input)),
      headers: (init.headers ?? {}) as Record<string, string>,
      body: typeof init.body === "string" ? init.body : "",
    };
    calls.push(call);
    for (const route of routes) {
      const answer = route(call);
      if (answer) {
        return new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { "content-type": "application/json" },
        });
      }
    }
    throw new Error(`unexpected request ${call.method} ${call.url.pathname}${call.url.search}`);
  }) as typeof fetch;
  return { fetchFn, calls };
}

const on =
  (method: string, path: string, status: number, body: unknown, query?: string): Route =>
  (call) =>
    call.method === method &&
    call.url.pathname === path &&
    (query === undefined || call.url.searchParams.toString().includes(query))
      ? { status, body }
      : undefined;

const publicKey = on("GET", "/v2/public-key", 200, {
  publicKeys: [{ content: publicPem(stark.publicKey), created: "2026-03-02T14:30:00+00:00" }],
});

function provider(...routes: Route[]) {
  const { fetchFn, calls } = fakeFetch(...routes);
  const client = new StarkBankClient({
    environment: "sandbox",
    credentials: { projectId: "5656565656565656", privateKey: privatePem(ours.privateKey) },
    fetch: fetchFn,
    now: () => new Date("2026-12-21T13:00:00Z"),
  });
  return { provider: new StarkBankPaymentProvider(client), calls };
}

const transferOrder: PaymentOrder = {
  reference: recorded.REFERENCE,
  amountCentavos: 123_456,
  description: "AP Autopilot NF 4101",
  payee: { name: "Papelaria Ficticia Ltda", taxId: "11222333000181" },
  instruction: { kind: "transfer", bankCode: "341", branch: "0912", account: "48213-7" },
};

const boletoOrder: PaymentOrder = {
  ...transferOrder,
  amountCentavos: 98_700,
  description: "NF 777",
  instruction: {
    kind: "boleto",
    linhaDigitavel: "34191.09107 05447.947309 71544.640008 8 84660000011631",
  },
};

const noneTagged = (path: string, list: string) =>
  on("GET", path, 200, { cursor: null, [list]: [] });

describe("StarkBankClient", () => {
  it("signs accessId:accessTime:body with the project key and talks to the sandbox", async () => {
    const { provider: p, calls } = provider(
      noneTagged("/v2/transfer", "transfers"),
      on("POST", "/v2/transfer", 200, recorded.created),
    );
    await p.submit(transferOrder);
    const post = calls.find((c) => c.method === "POST");
    expect(post?.url.origin).toBe("https://sandbox.api.starkbank.com");
    expect(post?.headers["Access-Id"]).toBe("project/5656565656565656");
    expect(post?.headers["Access-Time"]).toBe(String(Date.parse("2026-12-21T13:00:00Z") / 1000));
    const message = `project/5656565656565656:${post?.headers["Access-Time"]}:${post?.body}`;
    const signature = Buffer.from(post?.headers["Access-Signature"] ?? "", "base64");
    expect(verify("sha256", Buffer.from(message), ours.publicKey, signature)).toBe(true);
    const get = calls.find((c) => c.method === "GET");
    const getMessage = `project/5656565656565656:${get?.headers["Access-Time"]}:`;
    expect(
      verify(
        "sha256",
        Buffer.from(getMessage),
        ours.publicKey,
        Buffer.from(get?.headers["Access-Signature"] ?? "", "base64"),
      ),
    ).toBe(true);
  });

  it("uses the production host only when asked to", () => {
    const client = new StarkBankClient({ environment: "production" });
    expect(client.baseUrl).toBe("https://api.starkbank.com");
  });

  it("refuses to call the API without credentials", async () => {
    const client = new StarkBankClient({ environment: "sandbox", fetch: fakeFetch().fetchFn });
    await expect(client.get("/v2/transfer", recorded as never)).rejects.toThrow(
      /STARKBANK_PROJECT_ID/,
    );
  });

  it("treats a 5xx, a 429 and a dropped connection as worth retrying", async () => {
    for (const status of [500, 503, 429]) {
      const { provider: p } = provider(on("GET", "/v2/transfer", status, {}));
      await expect(p.submit(transferOrder)).rejects.toBeInstanceOf(StarkUnavailableError);
    }
    const broken = new StarkBankClient({
      environment: "sandbox",
      credentials: { projectId: "1", privateKey: privatePem(ours.privateKey) },
      fetch: (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch,
    });
    await expect(new StarkBankPaymentProvider(broken).submit(transferOrder)).rejects.toBeInstanceOf(
      StarkUnavailableError,
    );
  });

  it("reports the codes Stark Bank sends with a 400", async () => {
    const { fetchFn } = fakeFetch(on("GET", "/v2/transfer", 400, recorded.duplicate));
    const client = new StarkBankClient({
      environment: "sandbox",
      credentials: { projectId: "1", privateKey: privatePem(ours.privateKey) },
      fetch: fetchFn,
    });
    const error = await client.get("/v2/transfer", recorded as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StarkInputError);
    expect((error as StarkInputError).message).toMatch(/invalidExternalId/);
  });
});

describe("StarkBankPaymentProvider.submit", () => {
  it("sends a TED with the reference as externalId and tag", async () => {
    const { provider: p, calls } = provider(
      noneTagged("/v2/transfer", "transfers"),
      on("POST", "/v2/transfer", 200, recorded.created),
    );
    const sent = await p.submit(transferOrder);
    expect(sent).toEqual({
      providerPaymentId: "5412038532661248",
      method: "ted",
      state: { status: "processing" },
    });
    const body = JSON.parse(calls.find((c) => c.method === "POST")?.body ?? "{}");
    expect(body.transfers[0]).toMatchObject({
      amount: 123_456,
      bankCode: "341",
      branchCode: "0912",
      accountNumber: "48213-7",
      taxId: "11222333000181",
      externalId: recorded.REFERENCE,
      tags: [recorded.REFERENCE],
    });
  });

  it("sends Pix when the bank is given by its 8-digit ISPB", async () => {
    const { provider: p } = provider(
      noneTagged("/v2/transfer", "transfers"),
      on("POST", "/v2/transfer", 200, recorded.created),
    );
    const sent = await p.submit({
      ...transferOrder,
      instruction: { kind: "transfer", bankCode: "20018183", branch: "0001", account: "1234-5" },
    });
    expect(sent.method).toBe("pix");
  });

  it("pays a boleto by its linha digitável", async () => {
    const { provider: p, calls } = provider(
      noneTagged("/v2/boleto-payment", "payments"),
      on("POST", "/v2/boleto-payment", 200, recorded.createdBoleto),
    );
    const sent = await p.submit(boletoOrder);
    expect(sent).toMatchObject({ providerPaymentId: "6693962735681536", method: "boleto" });
    const body = JSON.parse(calls.find((c) => c.method === "POST")?.body ?? "{}");
    expect(body.payments[0]).toMatchObject({
      line: boletoOrder.instruction.kind === "boleto" ? boletoOrder.instruction.linhaDigitavel : "",
      amount: 98_700,
      tags: [recorded.REFERENCE],
    });
    expect(body.payments[0].description.length).toBeGreaterThanOrEqual(10);
  });

  it("does not create anything when an earlier attempt already reached Stark Bank", async () => {
    for (const [path, list, entity] of [
      ["/v2/transfer", "transfers", recorded.transfer("processing")],
      ["/v2/boleto-payment", "payments", recorded.boletoPayment("processing")],
    ] as const) {
      const { provider: p, calls } = provider(
        on("GET", path, 200, { cursor: null, [list]: [entity] }),
      );
      const sent = await p.submit(list === "payments" ? boletoOrder : transferOrder);
      expect(sent.providerPaymentId).toBe(entity.id);
      expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
      expect(calls[0]?.url.searchParams.get("tags")).toBe(recorded.REFERENCE);
    }
  });

  it("adopts the transfer a lost response created when the retry is refused as a duplicate", async () => {
    let lookups = 0;
    const { provider: p } = provider(
      (call) =>
        call.method === "GET" && call.url.pathname === "/v2/transfer"
          ? {
              status: 200,
              body: {
                cursor: null,
                transfers: lookups++ === 0 ? [] : [recorded.transfer("processing")],
              },
            }
          : undefined,
      on("POST", "/v2/transfer", 400, recorded.duplicate),
    );
    const sent = await p.submit(transferOrder);
    expect(sent.providerPaymentId).toBe("5412038532661248");
  });

  it("turns a refused order into a rejection, which the workflow does not retry", async () => {
    const { provider: p } = provider(
      noneTagged("/v2/transfer", "transfers"),
      on("POST", "/v2/transfer", 400, {
        errors: [{ code: "invalidAccountNumber", message: "Account number is invalid" }],
      }),
    );
    await expect(p.submit(transferOrder)).rejects.toThrow(PaymentRejectedError);
    await expect(p.submit(transferOrder)).rejects.toThrow(/invalidAccountNumber/);
  });

  it("only counts a tagged entity with exactly this reference", async () => {
    const other = recorded.transfer("processing", { id: "1", tags: ["pay-someone-else-1"] });
    const { provider: p, calls } = provider(
      on("GET", "/v2/transfer", 200, { cursor: null, transfers: [other] }),
      on("POST", "/v2/transfer", 200, recorded.created),
    );
    await p.submit(transferOrder);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });
});

describe("StarkBankPaymentProvider.status", () => {
  const handle = {
    providerPaymentId: "5412038532661248",
    method: "ted" as const,
    reference: recorded.REFERENCE,
    amountCentavos: 123_456,
  };

  it.each([
    ["created", "processing"],
    ["processing", "processing"],
    ["confirmed", "processing"],
    ["success", "paid"],
  ])("reads %s as %s", async (stark, ours) => {
    const { provider: p } = provider(
      on("GET", "/v2/transfer/5412038532661248", 200, { transfer: recorded.transfer(stark) }),
    );
    expect((await p.status(handle)).status).toBe(ours);
  });

  it("gives the time Stark Bank last updated a paid transfer", async () => {
    const { provider: p } = provider(
      on("GET", "/v2/transfer/5412038532661248", 200, { transfer: recorded.transfer("success") }),
    );
    expect(await p.status(handle)).toEqual({
      status: "paid",
      paidAt: "2026-12-21T13:05:00.000000+00:00",
    });
  });

  it("explains a failure with the errors on the failed log", async () => {
    const { provider: p, calls } = provider(
      on("GET", "/v2/transfer/5412038532661248", 200, { transfer: recorded.transfer("failed") }),
      on("GET", "/v2/transfer/log", 200, recorded.failedLog),
    );
    expect(await p.status(handle)).toEqual({
      status: "failed",
      reason: "Receiver account is closed",
    });
    expect(calls[1]?.url.searchParams.get("transferIds")).toBe("5412038532661248");
  });

  it("still reports a canceled boleto payment as failed when its log cannot be read", async () => {
    const { provider: p } = provider(
      on("GET", "/v2/boleto-payment/6693962735681536", 200, {
        payment: recorded.boletoPayment("canceled"),
      }),
      on("GET", "/v2/boleto-payment/log", 500, {}),
    );
    const state = await p.status({
      ...handle,
      providerPaymentId: "6693962735681536",
      method: "boleto",
    });
    expect(state).toEqual({ status: "failed", reason: "Stark Bank marked the payment canceled" });
  });
});

describe("StarkBankPaymentProvider.parseWebhook", () => {
  const signed = (body: unknown, key = stark.privateKey) => {
    const raw = JSON.stringify(body);
    return { raw, signature: sign("sha256", Buffer.from(raw), key).toString("base64") };
  };

  it("reads a signed transfer event", async () => {
    const { provider: p } = provider(publicKey);
    const { raw, signature } = signed(recorded.transferEvent("success"));
    expect(await p.parseWebhook(raw, { "digital-signature": signature })).toEqual({
      eventId: "4537025176797184",
      providerPaymentId: "5412038532661248",
      status: "paid",
    });
  });

  it("reads a signed boleto payment event", async () => {
    const { provider: p } = provider(publicKey);
    const { raw, signature } = signed(recorded.boletoPaymentEvent("failed"));
    expect(await p.parseWebhook(raw, { "digital-signature": signature })).toMatchObject({
      providerPaymentId: "6693962735681536",
      status: "failed",
    });
  });

  it("ignores subscriptions that are not payments we send", async () => {
    const { provider: p } = provider(publicKey);
    const { raw, signature } = signed(recorded.invoiceEvent);
    expect(await p.parseWebhook(raw, { "digital-signature": signature })).toBeNull();
  });

  it("refuses an event signed by anyone but Stark Bank", async () => {
    const { provider: p } = provider(publicKey);
    const { raw, signature } = signed(recorded.transferEvent("success"), ours.privateKey);
    await expect(p.parseWebhook(raw, { "digital-signature": signature })).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });

  it("refuses a body changed after it was signed", async () => {
    const { provider: p } = provider(publicKey);
    const { signature } = signed(recorded.transferEvent("failed"));
    const forged = JSON.stringify(recorded.transferEvent("success"));
    await expect(p.parseWebhook(forged, { "digital-signature": signature })).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });

  it("refuses an event with no signature without asking for the key", async () => {
    const { provider: p, calls } = provider(publicKey);
    await expect(p.parseWebhook("{}", {})).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
    await expect(p.parseWebhook("{}", { "digital-signature": "" })).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
    expect(calls).toHaveLength(0);
  });

  it("fetches the key once and again only when a signature stops matching", async () => {
    const { provider: p, calls } = provider(publicKey);
    for (let i = 0; i < 3; i++) {
      const { raw, signature } = signed(recorded.transferEvent("success", `e${i}`));
      await p.parseWebhook(raw, { "digital-signature": signature });
    }
    expect(calls.filter((c) => c.url.pathname === "/v2/public-key")).toHaveLength(1);
    const { raw, signature } = signed(recorded.transferEvent("success"), ours.privateKey);
    await p.parseWebhook(raw, { "digital-signature": signature }).catch(() => undefined);
    expect(calls.filter((c) => c.url.pathname === "/v2/public-key")).toHaveLength(2);
  });

  it("verifies webhooks without our private key, as the API does", async () => {
    const client = new StarkBankClient({
      environment: "sandbox",
      fetch: fakeFetch(publicKey).fetchFn,
    });
    const { raw, signature } = signed(recorded.transferEvent("success"));
    await expect(
      new StarkBankPaymentProvider(client).parseWebhook(raw, { "digital-signature": signature }),
    ).resolves.toMatchObject({ status: "paid" });
  });
});
