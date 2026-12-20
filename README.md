# AP Autopilot

> Accounts-payable automation for Brazilian companies: AI reads invoices, rules catch fraud, humans approve only the exceptions — and every AI decision is regression-tested in CI.

**Live demo:** [matfsouza.github.io/ap-autopilot](https://matfsouza.github.io/ap-autopilot/). The dashboard runs in your browser against a mocked API with made-up Brazilian suppliers, so there is nothing to sign up for. Pick one of the three demo profiles (analyst, manager, director) to see how approval limits change what each person can do.

<p>
  <img src="docs/screenshots/overview-light.jpg" alt="Overview: invoices processed today, auto-approval rate, fraud blocked, a 7-day chart and a live activity feed" />
</p>
<p>
  <img src="docs/screenshots/invoice-review-dark.jpg" alt="Invoice under review in the dark theme, with the extracted fields next to the document and a low-confidence due date highlighted" width="49%" />
  <img src="docs/screenshots/audit-tampered.jpg" alt="Audit trail after an event was edited in the database: the hash check fails at that event" width="49%" />
</p>

**Status:** 🚧 Phase 0 — architecture and foundations. See the [roadmap](docs/roadmap.md).

---

## The problem

Every company pays suppliers. Today a finance analyst opens email, types invoice data into a spreadsheet, checks it against the purchase order, chases an approval over chat, schedules the payment and, at month end, matches every bank-statement line to an invoice by hand.

It is slow, repetitive and risky: a typo becomes a late fee, a resent email becomes a **duplicate payment**, and a tampered boleto sends money to a **fraudster**.

## What AP Autopilot does

```mermaid
flowchart LR
    A[Email / upload / NF-e XML] --> B[Extract<br/>XML parser or LLM]
    B --> C[Validate<br/>CNPJ · duplicates · 3-way match · fraud]
    C --> D{Needs a human?}
    D -- no --> E[Auto-approve]
    D -- yes --> F[Approval in Slack<br/>by approval limit]
    E --> G[Schedule payment]
    F --> G
    G --> H[Reconcile with bank statement]
    H --> I[(Tamper-evident audit log)]
```

| Capability                     | How                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Reads any invoice**          | NF-e XML parsed deterministically; PDFs and images extracted by an LLM with a **confidence score per field**                       |
| **Catches fraud**              | Boleto beneficiary vs. supplier CNPJ, _linha digitável_ check digits, Pix key ownership, changed bank details, new-supplier alerts |
| **Enforces internal controls** | Three-way match (PO × invoice × goods receipt), approval limits per role, segregation of duties                                    |
| **Never pays twice**           | Idempotent, durable workflows (Temporal) — retries never duplicate side effects                                                    |
| **Explains every decision**    | Each step writes its reason to a hash-chained, tamper-evident audit log                                                            |
| **Gets better on its own**     | Every human correction becomes a regression test in [agent-eval-ci](../agent-eval-ci)                                              |

## Architecture at a glance

See [docs/architecture.md](docs/architecture.md) for the full design and [docs/adr](docs/adr) for the reasoning behind each decision.

| Layer               | Technology                                                                    |
| ------------------- | ----------------------------------------------------------------------------- |
| Dashboard           | Vite · React · TypeScript · TanStack Router/Query · Tailwind (ADR 0010)       |
| API + workflows     | Node.js · TypeScript · **Temporal**                                           |
| Document extraction | Python · FastAPI · provider-agnostic LLM (Gemini, Ollama, Claude — ADR 0005)  |
| Data                | PostgreSQL                                                                    |
| Approvals           | Slack interactive messages                                                    |
| Infra               | Docker · Terraform · GitHub Actions · Oracle Cloud Always Free (AWS optional) |
| Observability       | OpenTelemetry · Grafana                                                       |
| AI quality gate     | [agent-eval-ci](../agent-eval-ci)                                             |

## Targets (measured, published in the README as they are reached)

| Metric                                  | Target                                  |
| --------------------------------------- | --------------------------------------- |
| Field-level extraction accuracy         | ≥ 97%                                   |
| Invoices processed end-to-end in < 60 s | ≥ 95% (SLO)                             |
| Duplicate payments                      | 0 (enforced by design, proven by tests) |
| Fraud scenarios caught in eval suite    | 100%                                    |
| Throughput (load test)                  | ≥ 1,000 invoices/hour                   |

## Repository layout

```
apps/       web dashboard (Vite + React)
services/   api + workflows (TypeScript), extractor (Python)
infra/      docker compose, Terraform
docs/       architecture, ADRs, roadmap, runbook
```

## License

MIT
