# AP Autopilot

[![CI](https://github.com/matfsouza/ap-autopilot/actions/workflows/ci.yml/badge.svg)](https://github.com/matfsouza/ap-autopilot/actions/workflows/ci.yml) [![Evals](https://github.com/matfsouza/ap-autopilot/actions/workflows/evals.yml/badge.svg)](https://github.com/matfsouza/ap-autopilot/actions/workflows/evals.yml) [![Security](https://github.com/matfsouza/ap-autopilot/actions/workflows/security.yml/badge.svg)](https://github.com/matfsouza/ap-autopilot/actions/workflows/security.yml)

> Accounts-payable automation for Brazilian companies. AI reads invoices, rules catch fraud, people approve only the exceptions, and every AI decision is regression-tested in CI.

**Live demo:** [matfsouza.github.io/ap-autopilot](https://matfsouza.github.io/ap-autopilot/). The dashboard runs in your browser against a mocked API with made-up Brazilian suppliers, so there is nothing to sign up for. Pick one of the three demo profiles (analyst, manager, director) to see how approval limits change what each person can do.

<p>
  <img src="docs/screenshots/overview-light.jpg" alt="Overview: invoices processed today, auto-approval rate, fraud blocked, a 7-day chart and a live activity feed" />
</p>
<p>
  <img src="docs/screenshots/invoice-review-dark.jpg" alt="Invoice under review in the dark theme, with the extracted fields next to the document and a low-confidence due date highlighted" width="49%" />
  <img src="docs/screenshots/audit-tampered.jpg" alt="Audit trail after an event was edited in the database: the hash check fails at that event" width="49%" />
</p>

**Status:** the full pipeline works end to end locally, from upload to payment to reconciliation. The production stack is ready to deploy but not hosted yet. See the [roadmap](docs/roadmap.md) for what's next.

**What works today:**

- Locally, end to end: upload, extraction, checks, approval, payment through the fake provider or the Stark Bank sandbox ([docs/payments.md](docs/payments.md)), then reconciliation with an OFX statement.
- The live demo is a browser-only mock. Nothing behind it is hosted yet.
- There is no self-service sign-up: companies and users come from the seed script.
- The sandbox moves no real money, and the Stark Bank provider has so far been tested against recorded responses, not a live sandbox run.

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
| **Never pays twice**           | Idempotent, durable workflows (Temporal): retries never duplicate side effects                                                     |
| **Explains every decision**    | Each step writes its reason to a hash-chained, tamper-evident audit log                                                            |
| **Gets better on its own**     | Every human correction becomes a regression test in [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci)                    |

## Architecture at a glance

See [docs/architecture.md](docs/architecture.md) for the full design and [docs/adr](docs/adr) for the reasoning behind each decision.

| Layer               | Technology                                                                    |
| ------------------- | ----------------------------------------------------------------------------- |
| Dashboard           | Vite · React · TypeScript · TanStack Router/Query · Tailwind (ADR 0010)       |
| API + workflows     | Node.js · TypeScript · Fastify · zod · **Temporal**                           |
| Document extraction | Python · FastAPI · provider-agnostic LLM (Gemini, Ollama, Claude; ADR 0005)   |
| Data                | PostgreSQL · Drizzle · row-level security per tenant                          |
| Approvals           | Slack interactive messages                                                    |
| Payments            | Fake provider by default · Stark Bank sandbox, webhooks verified (ADR 0011)   |
| Infra               | Docker · Terraform · GitHub Actions · Oracle Cloud Always Free (AWS optional) |
| Observability       | OpenTelemetry · Grafana                                                       |
| AI quality gate     | [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci)                   |

## Where it stands

| What                               | Today                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit, integration and e2e tests    | 620+ unit (plus 225 in the Python extractor), 137 integration against a real Postgres and Temporal's test server, 27 Playwright end-to-end |
| Domain rules coverage              | ~99% lines, CI fails below 95%                                                                                                             |
| Eval suites in CI                  | 34 scenarios (11 critical) for extraction and triage, all passing¹                                                                         |
| Real model (Gemini 3.5 Flash-Lite) | 83 of 83 answers correct on the extraction suite; 9 runs hit free-tier rate limits ([details](docs/evals.md#first-real-run))               |
| Dashboard initial JS               | 110 KB gzip, CI fails above 120 KB                                                                                                         |
| Security scans                     | CodeQL, gitleaks, npm audit, pip-audit, Trivy on every PR; threat model in [docs/threat-model.md](docs/threat-model.md)                    |

## Targets

These are goals for a real deployment, not results yet.

| Metric                                  | Target                                  |
| --------------------------------------- | --------------------------------------- |
| Field-level extraction accuracy¹        | ≥ 97%                                   |
| Invoices processed end-to-end in < 60 s | ≥ 95% (SLO)                             |
| Duplicate payments                      | 0 (enforced by design, proven by tests) |
| Fraud scenarios caught in eval suite¹   | 100%                                    |
| Throughput (load test)                  | ≥ 1,000 invoices/hour                   |

¹ The CI eval suite runs on synthetic fixtures with the fake provider, which answers from golden files, so it checks the pipeline around the model rather than a model. Numbers for real models come from the runs described in [docs/evals.md](docs/evals.md#comparing-models-locally).

## Getting started

You need Node 24+, Docker and npm. Everything below runs from the repository root.

```bash
npm ci
cp .env.example .env          # local defaults work as they are
npm run dev:infra             # Postgres, Temporal (UI on :8233) and the extractor
npm run db:migrate
```

Start the worker and the API in two terminals:

```bash
npm run dev:worker
npm run dev:api               # http://localhost:3001, spec at /api/v1/openapi.json
```

Then fill the database with a demo company. The seed creates 6 suppliers, three users and 28 invoices spread over the last two weeks. Some go through the real workflows, so the worker has to be running:

```bash
npm run db:seed
```

The users are `ana@demo.dev` (analyst), `bruno@demo.dev` (manager, up to R$ 50.000) and `carla@demo.dev` (director). They share the password `demo-password-123`, or whatever you set in `SEED_PASSWORD`.

Finally, the dashboard:

```bash
VITE_API_URL=http://localhost:3001 npm run dev -w @ap/web    # http://localhost:5173
```

A few switches worth knowing:

- `LLM_PROVIDER=fake` is the default, so PDFs and images are "read" without calling any model. Set it to `gemini`, `ollama` or `anthropic` with the matching key to try a real one.
- `DEMO_MODE=true` adds the routes the dashboard uses to tamper with an audit event and restore it, plus a sample OFX statement. The API refuses to start with it in production.
- `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` and `SLACK_APPROVALS_CHANNEL` turn on approvals in Slack. Without them the worker logs the request instead.
- `npm run dev:traces` starts Jaeger. Set `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` and traces from the API and worker show up at http://localhost:16686.
- `npm run export:evals` turns fields people corrected into [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci) suites under `evals/corrections/`.

Tests:

```bash
npm test                      # unit tests, no services needed
npm run test:integration      # needs npm run dev:infra
npm run evals                 # agent-eval-ci suites, see docs/evals.md
```

`npm run dev:infra:reset` drops the volumes if you want to start over.

## Deploying

The production stack runs on a single Oracle Cloud Always Free Ampere VM with Docker Compose: Postgres-backed Temporal, Caddy with automatic HTTPS, and an optional OpenTelemetry, Tempo, Prometheus and Grafana profile. [docs/deploy.md](docs/deploy.md) walks through the account, Terraform, DNS, first deploy, backups, rollback and the k6 load test.

## Repository layout

```
apps/web            dashboard (Vite + React)
packages/domain     pure business rules: NF-e, boleto, Pix, checks, approvals, audit, OFX
packages/db         schema, migrations, row-level security
packages/telemetry  OpenTelemetry setup
services/api        HTTP API (Fastify)
services/workflows  Temporal workflows and activities
services/extractor  document extraction (Python)
evals/              agent-eval-ci suites and baseline
infra/              docker compose, Terraform, k6, backups
docs/               architecture, ADRs, evals, deploy, threat model, LGPD
```

## License

MIT
