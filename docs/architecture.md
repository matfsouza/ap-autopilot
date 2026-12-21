# Architecture — AP Autopilot

This document describes _what_ the system does and _why_ it is built this way. Individual decisions are recorded as ADRs in [`adr/`](adr).

## 1. Domain glossary

| Term                      | Meaning                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| **Contas a pagar (AP)**   | The process of receiving, approving, paying and reconciling supplier bills                      |
| **NF-e**                  | Brazilian electronic invoice. Comes as a digitally signed XML with a 44-digit _chave de acesso_ |
| **DANFE**                 | The printable PDF representation of an NF-e                                                     |
| **Boleto**                | Brazilian bank slip. Its _linha digitável_ encodes bank, amount, due date and check digits      |
| **Pedido de compra (PO)** | Purchase order: what the company agreed to buy, at which price                                  |
| **Recebimento**           | Goods receipt: what actually arrived                                                            |
| **Three-way match**       | Invoice must agree with PO and goods receipt within tolerances                                  |
| **Alçada**                | Approval limit: the maximum amount a role may approve                                           |
| **Segregação de funções** | Segregation of duties: the person who registers a bill cannot approve it                        |
| **Conciliação**           | Reconciliation: matching each bank-statement line to a paid bill                                |

## 2. Context

```mermaid
flowchart TB
    supplier[Supplier] -- email with PDF / XML --> inbox[Inbound email]
    analyst[Finance analyst] -- uploads, reviews --> web[Dashboard]
    approver[Manager / Director] -- approve / reject --> slack[Slack]
    bank[Bank] -- OFX statement --> web
    subgraph AP Autopilot
      inbox --> api[API + Temporal workers]
      web --> api
      slack --> api
      api --> extractor[Extractor service]
      api --> db[(PostgreSQL)]
      api --> s3[(Object storage)]
    end
    api -- CNPJ lookup --> receita[BrasilAPI / Receita]
    extractor -- structured output --> llm[LLM provider<br/>Gemini · Ollama · Claude]
```

## 3. Components

| Component            | Language              | Responsibility                                                                       |
| -------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| `apps/web`           | TypeScript (Vite SPA) | Dashboard: inbox, review queue, approvals, reconciliation, metrics                   |
| `services/api`       | TypeScript            | REST API, auth, tenancy, webhooks (email, Slack, payment provider), starts workflows |
| `services/workflows` | TypeScript (Temporal) | Durable orchestration of the invoice lifecycle                                       |
| `services/extractor` | Python (FastAPI)      | Turns documents into structured fields with per-field confidence                     |
| `packages/domain`    | TypeScript            | Pure business rules: validators, matching, fraud checks. No I/O → trivially testable |

The **domain package is pure functions**. Workflows call it; it never calls the network. This keeps the most important logic fast to test and easy to reason about.

## 4. Invoice lifecycle (state machine)

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> Extracted: XML parsed / LLM extracted
    Extracted --> NeedsReview: low-confidence field
    NeedsReview --> Extracted: human corrects
    Extracted --> Validated: all checks run
    Validated --> Blocked: fraud signal
    Validated --> AutoApproved: within auto-approve policy
    Validated --> PendingApproval: above limit or mismatch
    PendingApproval --> Approved
    PendingApproval --> Rejected
    AutoApproved --> Scheduled
    Approved --> Scheduled
    Scheduled --> Paid: provider confirms
    Scheduled --> PaymentFailed: provider refuses
    PaymentFailed --> Scheduled: approver sends it again
    Paid --> Reconciled
    Blocked --> [*]
    Rejected --> [*]
    Reconciled --> [*]
```

Each transition is an **activity** inside one Temporal workflow per invoice (workflow id = invoice dedupe key). Temporal persists progress, so a crash mid-way resumes from the last completed step.

On the due date the workflow sends the payment through a `PaymentProvider` (a fake one by default, or the Stark Bank sandbox; ADR 0011) and waits. A signed webhook wakes it early; otherwise it polls the provider with a growing interval. Only the provider's answer moves the invoice to `Paid` or `PaymentFailed`. See [payments.md](payments.md).

## 5. Core invariants

These are the promises the system must never break. Each one has dedicated tests.

1. **An invoice is paid at most once.**
   - Dedupe key: NF-e `chave de acesso`, or `supplierCNPJ + normalized number + series + amount` for non-NF-e documents.
   - Workflow id = dedupe key, so Temporal itself refuses a second workflow for the same invoice.
   - Payment activity uses an idempotency key; retries cannot create a second payment.
   - Each attempt sent to the provider carries one reference (`pay-<invoiceId>-<attempt>`), and the provider is asked for it before anything is created.
2. **No one approves what they registered** (segregation of duties).
3. **No approval above the approver's limit** (alçada).
4. **Every state change writes an audit event**, and the audit log is hash-chained: `hash = sha256(prev_hash + event)`. Editing history breaks the chain and is detected by a verifier job.
5. **Money is never a float.** Amounts are integers in centavos.

## 6. Validation and fraud checks (domain package)

| Check                                                          | Deterministic? | Outcome on failure           |
| -------------------------------------------------------------- | -------------- | ---------------------------- |
| NF-e XML signature + chave de acesso check digit               | yes            | Blocked                      |
| CNPJ check digits                                              | yes            | NeedsReview                  |
| CNPJ active at Receita                                         | network        | PendingApproval              |
| Duplicate (dedupe key)                                         | yes            | Rejected as duplicate        |
| Three-way match within tolerance (default 2%)                  | yes            | PendingApproval with diff    |
| Boleto linha digitável check digits (FEBRABAN mod 10 / mod 11) | yes            | Blocked                      |
| Boleto beneficiary CNPJ ≠ supplier CNPJ                        | yes            | **Blocked — possible fraud** |
| Pix key not owned by supplier                                  | network        | Blocked                      |
| Supplier bank details changed since last payment               | yes            | PendingApproval + alert      |
| First invoice from a new supplier                              | yes            | PendingApproval              |

Every check returns `{ passed, severity, reason }`. Reasons are human-readable and go straight to the audit log and the Slack message.

## 7. AI design

- **Deterministic first.** NF-e XML never touches the LLM. The LLM only handles PDFs/images (DANFE, service invoices, boletos).
- **Structured output** with a JSON schema. Every field returns `{ value, confidence, evidence }`, where evidence is the text span it came from.
- **Confidence routing.** Fields below threshold go to `NeedsReview`; thresholds are per field (amount and CNPJ are strict, description is lenient).
- **Provider-agnostic.** Gemini, Ollama, Claude or a fake provider behind one interface, chosen by config (ADR 0005).
- **Cost per invoice is tracked.** One model per provider today; running a cheaper model first and the larger one only on low confidence is on the [roadmap](roadmap.md).
- **Graceful degradation.** If the LLM API is down, invoices queue in `NeedsReview` instead of failing.
- **Prompt versioning.** Prompts live in the repo, versioned, and every change is gated by agent-eval-ci.
- **Correction flywheel.** When a human corrects a field, the original document + corrected value are exported as a new eval case.

## 8. Data model (initial)

```mermaid
erDiagram
    TENANT ||--o{ USER : has
    TENANT ||--o{ SUPPLIER : has
    SUPPLIER ||--o{ BANK_ACCOUNT : has
    SUPPLIER ||--o{ PURCHASE_ORDER : receives
    PURCHASE_ORDER ||--o{ GOODS_RECEIPT : fulfilled_by
    SUPPLIER ||--o{ INVOICE : issues
    INVOICE ||--o{ INVOICE_FIELD : has
    INVOICE ||--o{ CHECK_RESULT : has
    INVOICE ||--o{ APPROVAL : needs
    INVOICE ||--o| PAYMENT : paid_by
    PAYMENT ||--o| RECONCILIATION : matched_by
    BANK_TRANSACTION ||--o| RECONCILIATION : matched_by
    TENANT ||--o{ AUDIT_EVENT : records
```

Multi-tenancy: every table carries `tenant_id`, enforced with PostgreSQL row-level security.

## 9. Failure handling

| Failure                       | Behaviour                                                       |
| ----------------------------- | --------------------------------------------------------------- |
| LLM timeout / 5xx             | Temporal retries with backoff; after N attempts → `NeedsReview` |
| Receita / BrasilAPI down      | Retry; if still down, continue but flag `PendingApproval`       |
| Worker crash                  | Temporal resumes the workflow on another worker                 |
| Same email delivered twice    | Same dedupe key → same workflow id → ignored                    |
| Slack approval never answered | Reminder after 24 h, escalation after 48 h (Temporal timers)    |

## 10. Observability

- OpenTelemetry traces span API → workflow → extractor → LLM.
- Metrics: invoices by state, time-to-process, LLM cost per invoice, auto-approval rate, fraud blocks.
- SLO: 95% of invoices reach `Validated` in < 60 s.

## 11. Security and LGPD

- Secrets in environment / AWS Secrets Manager, never in the repo; secret scanning in CI.
- Personal data (names, CPF) masked in logs.
- Least-privilege IAM; object storage private with signed URLs.
- Threat model in [`threat-model.md`](threat-model.md), personal data and retention in [`lgpd.md`](lgpd.md), reporting policy in [`SECURITY.md`](../SECURITY.md).

## 12. Testing strategy

| Level        | Tool              | What it covers                                         |
| ------------ | ----------------- | ------------------------------------------------------ |
| Unit         | Vitest / pytest   | Domain rules, validators, parsers                      |
| Integration  | Vitest + Postgres | API against a real PostgreSQL (a CI service container) |
| Workflow     | Temporal test env | Retries, timers, idempotency (time-skipping)           |
| End-to-end   | Playwright        | Upload → approve → reconcile in the dashboard          |
| AI behaviour | agent-eval-ci     | Extraction accuracy, fraud scenarios, regression gate  |
| Load         | k6                | Throughput and SLO under load                          |
