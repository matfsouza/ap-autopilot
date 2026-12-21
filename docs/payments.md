# Payments

How an approved invoice turns into a payment, and how to try it: first with the fake provider, which needs nothing, then against the Stark Bank sandbox, which moves no real money. The design and its trade-offs are in [ADR 0011](adr/0011-payment-providers-and-webhooks.md).

## What happens on the due date

```mermaid
sequenceDiagram
    participant WF as invoiceLifecycle
    participant P as PaymentProvider
    participant API as API webhook
    WF->>WF: sleep until the due date
    WF->>P: submit(reference pay-<invoice>-<attempt>)
    P-->>WF: providerPaymentId, processing
    P-)API: signed event (when it settles)
    API->>API: verify signature, store event once
    API-)WF: paymentUpdated
    WF->>P: status(providerPaymentId)
    P-->>WF: paid | failed(reason)
    Note over WF: no webhook? poll after 15 s (fake) or 30 min (Stark Bank),<br/>then double the wait up to 6 h
```

1. The workflow sends the payment. A boleto is paid by its linha digitável; anything else goes as a transfer to the supplier's bank account (TED for a 3-digit bank code, Pix when the bank is stored by its 8-digit ISPB). An invoice with neither fails at once with a reason, without calling the provider.
2. The payment is `processing` and the invoice stays `scheduled`. The dashboard shows "No banco".
3. A webhook only wakes the workflow up. The workflow then asks the provider for the status itself, so the outcome never depends on what a webhook body says.
4. `paid`: the invoice moves to `paid`; the audit event carries the provider, its payment id and the method. Reconciliation with the bank statement works as before.
5. `failed`: the invoice moves to `payment_failed` with the provider's reason. Nothing else happens until a manager or director, within their limit, presses "Mandar pagamento de novo" (or calls `POST /api/v1/invoices/{id}/payment/retry`). The person who registered the invoice and whoever last changed the supplier's bank details cannot do it. The new attempt gets a new reference.

A payment is never sent twice: the payment row is locked while it is sent, and before creating anything the provider looks the attempt's reference up and adopts what it finds. Transfers also carry the reference as `externalId`, which Stark Bank refuses to repeat.

## Settings

| Variable                       | Where       | Default   | Meaning                                                                  |
| ------------------------------ | ----------- | --------- | ------------------------------------------------------------------------ |
| `PAYMENT_PROVIDER`             | worker, API | `fake`    | `fake` or `starkbank`                                                    |
| `FAKE_PAYMENTS_WEBHOOK_SECRET` | API         | empty     | HMAC secret for fake webhooks. Empty means every fake webhook gets 401   |
| `STARKBANK_ENVIRONMENT`        | worker, API | `sandbox` | `sandbox` or `production`. Production is only used when set explicitly   |
| `STARKBANK_PROJECT_ID`         | worker      | empty     | Id of the Stark Bank project whose key signs the requests                |
| `STARKBANK_PRIVATE_KEY`        | worker      | empty     | PEM of that project's private key, on one line with `\n` for line breaks |

The API never loads the private key. It verifies Stark Bank webhooks with Stark Bank's public key, fetched from `GET /v2/public-key` and fetched again once if a signature stops matching.

## Try it with the fake provider

Nothing to sign up for. It is what the tests, `npm run db:seed` and the public demo use.

- Every payment is accepted as `processing` and comes back `paid` on the first check.
- **Any amount ending in 13 centavos fails** with "Destination account is closed (simulated failure)". Upload an invoice of, say, R$ 1.234,13 to see the failure path, then resend it from the invoice page. With the fake provider the resent attempt fails again, since the amount has not changed; in the in-browser demo a resent payment goes through.
- Due dates in the past or today are paid as soon as the invoice is approved.

To send a webhook by hand, set `FAKE_PAYMENTS_WEBHOOK_SECRET` in `.env`, take the provider reference from the invoice page (`fake_...`) and sign the exact body:

```bash
BODY='{"id":"evt-local-1","paymentId":"fake_xxxxxxxxxxxxxxxxxxxx","status":"paid"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$FAKE_PAYMENTS_WEBHOOK_SECRET" | sed 's/^.* //')
curl -s http://localhost:3001/api/v1/integrations/payments/webhook \
  -H 'Content-Type: application/json' -H "X-Fake-Signature: $SIG" -d "$BODY"
# {"outcome":"recorded"}; the same request again answers {"outcome":"duplicate"}
```

## Try it against the Stark Bank sandbox

The sandbox is free, separate from production and moves no real money. You create the account and the keys yourself; nothing here creates them for you.

1. Create a sandbox account at <https://web.starkbank.com/sandbox/create>.
2. Generate a key pair (Git Bash has OpenSSL on Windows):

   ```bash
   openssl ecparam -name secp256k1 -genkey -out privateKey.pem
   openssl ec -in privateKey.pem -pubout -out publicKey.pem
   ```

   Keep `privateKey.pem` out of the repository. `*.pem` is not special to git, so store it outside the project folder.

3. In the sandbox Web Banking, create a project (Integrations), paste `publicKey.pem` and note the project id.
4. Give the sandbox account a balance to pay from. Stark Bank pays most boletos and invoices you issue in the sandbox automatically within an hour, which is the usual way to fund it.
5. Point `.env` at it:

   ```bash
   PAYMENT_PROVIDER=starkbank
   STARKBANK_ENVIRONMENT=sandbox
   STARKBANK_PROJECT_ID=<your project id>
   ```

   and append the key on one line, with `\n` between its lines:

   ```bash
   printf 'STARKBANK_PRIVATE_KEY="%s"\n' "$(awk 'NF {printf "%s\\n", $0}' privateKey.pem)" >> .env
   ```

6. For webhooks, the API must be reachable over public HTTPS. Stark Bank suggests a tunnel such as ngrok for local work. In the sandbox Web Banking (or with `POST /v2/webhook`) subscribe the URL `https://<your tunnel>/api/v1/integrations/payments/webhook` to `transfer` and `boleto-payment`. Without webhooks it still works: the workflow polls every 30 minutes, doubling up to 6 hours.
7. Start the stack (`npm run dev:infra`, `npm run db:migrate`, `npm run db:seed`, `npm run dev:api`, `npm run dev:worker`) and approve an invoice due today. The worker log shows `payments: "starkbank", environment: "sandbox"` at start-up.

The seed suppliers carry made-up bank accounts at real bank codes (Itaú 341, Bradesco 237 and others). The sandbox decides what happens to a transfer to them; a refusal shows up as `payment_failed` with Stark Bank's reason, which is a fine way to see that path.

Going to production is out of scope for this project. Stark Bank's own checklist asks for a production account with CNPJ verification, new keys and new webhook subscriptions; the threat model lists what this code would still need.
