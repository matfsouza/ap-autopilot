# ADR 0011: Payment providers, settled by the provider's answer

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Until now an approved invoice was marked paid on its due date without anything leaving the system. To show the whole accounts-payable loop, payments have to go somewhere real enough to fail: a bank refuses an account, a webhook arrives twice or never, a request times out after the bank already accepted it.

Constraints:

- The project costs nothing to run. Tests, local development and the public demo cannot depend on a bank account.
- A payment must never be made twice (invariant 1), including across activity retries, worker crashes and lost responses.
- Webhooks are an untrusted input (threat model, section 5): they can be forged, replayed, delayed or delivered out of order.
- Moving money is as sensitive as approving it, so resending a failed payment needs the same segregation of duties.

## Options considered

1. **Mark paid on the due date** (what existed). Simple, but shows nothing about real failure modes.
2. **Integrate one bank directly.** Every Brazilian bank has its own API and onboarding; none offers a free, open sandbox that a reviewer can use.
3. **A `PaymentProvider` interface with a fake provider by default and a Stark Bank sandbox provider.** Stark Bank has a public sandbox you can sign up for, sends boletos, Pix and TED through one API, and signs both requests and webhooks with ECDSA.

## Decision

Option 3.

| Concern            | Choice                                                                                                                                                                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interface          | `submit(order)`, `status(handle)`, `parseWebhook(rawBody, headers)`. Orders carry a reference, the amount in centavos, the payee and either a linha digitável or bank details                                                                                                          |
| Default            | `FakePaymentProvider`: deterministic, offline, ids derived from the reference, amounts ending in 13 centavos fail                                                                                                                                                                      |
| Real provider      | `StarkBankPaymentProvider`, sandbox unless `STARKBANK_ENVIRONMENT=production`. Requests signed with `node:crypto` (secp256k1, SHA-256) over `accessId:accessTime:body`; plain `fetch`, no SDK                                                                                          |
| Method             | Boleto by linha digitável when the invoice has one; otherwise a transfer: TED for a COMPE bank code, Pix for an ISPB                                                                                                                                                                   |
| Idempotency        | One reference per attempt, `pay-<invoiceId>-<attempt>`. Transfers send it as `externalId` (unique at Stark Bank) and as a tag; boleto payments, which have no external id, only as a tag. Before creating, and again after a refusal, the provider looks the tag up and adopts a match |
| Who decides "paid" | Only `status()`, called by the workflow. A webhook signals `paymentUpdated`; it never carries the outcome into the database                                                                                                                                                            |
| Waiting            | After submit the workflow waits for the signal or a timer: the provider's hint (15 s fake, 30 min Stark Bank), doubling to a 6 h cap. No terminal timeout: silence is not failure                                                                                                      |
| Errors             | Provider 4xx (other than 429) is a rejection: the payment settles as `failed` with the reason and is not retried. Network errors, 5xx and 429 are retried by Temporal without limit, 5 s doubling to 30 min                                                                            |
| Failure state      | New invoice status `payment_failed` (`scheduled → paid / payment_failed`, `payment_failed → scheduled`). Resending is a Temporal update guarded by `canRetryPayment`: not the registrant, not whoever changed the bank details, within the limit                                       |
| Webhook endpoint   | `POST /api/v1/integrations/payments/webhook`: raw body, signature check, `payment_events` with unique `(provider, provider_event_id)`, then the signal, all in one transaction. Replays answer `duplicate`                                                                             |
| Keys               | The worker holds the private key. The API only verifies webhooks, with Stark Bank's public key, and never loads ours                                                                                                                                                                   |

## Consequences

- Good: the demo, the tests and `db:seed` exercise the same submit, webhook and settle code that the sandbox does, with no account.
- Good: a forged or replayed webhook cannot mark anything paid; at worst it makes the workflow ask the provider one extra time.
- Good: a lost webhook only delays settlement. A lost response after the bank accepted the payment is found by the reference lookup on the next try.
- Cost: boleto payments rely on a tag lookup for duplicate protection. Two submits racing each other could both miss the lookup. Temporal runs one attempt of an activity at a time unless it times out, and the HTTP timeout (20 s) sits well below the activity timeout (2 min), so this needs a crash in a narrow window. Written down as a residual risk.
- Cost: a payment stuck in `processing` stays there quietly. There is no alert yet for payments that take unusually long, and no daily sweep of undelivered Stark Bank events.
- Cost: suppliers only store COMPE bank codes, so the Stark Bank provider sends TED unless an ISPB is stored. Pix by key needs a DICT lookup and is not supported.
- The Stark Bank code is tested against recorded responses only. It has not been run against the live sandbox in CI, by design: tests never touch the network.
