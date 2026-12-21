<p align="center">
  <img src="docs/readme/banner.webp" alt="AP Autopilot: accounts payable on autopilot. Reads invoices, blocks fraud and routes approvals. Shown next to the dashboard overview." />
</p>

<p align="center">
  <a href="https://matfsouza.github.io/ap-autopilot/"><b>Open the live demo</b></a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/evals.md">Evals</a> ·
  <a href="docs/roadmap.md">Roadmap</a>
</p>

<p align="center">
  <a href="https://github.com/matfsouza/ap-autopilot/actions/workflows/ci.yml"><img src="https://github.com/matfsouza/ap-autopilot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/matfsouza/ap-autopilot/actions/workflows/evals.yml"><img src="https://github.com/matfsouza/ap-autopilot/actions/workflows/evals.yml/badge.svg" alt="Evals" /></a>
  <a href="https://github.com/matfsouza/ap-autopilot/actions/workflows/security.yml"><img src="https://github.com/matfsouza/ap-autopilot/actions/workflows/security.yml/badge.svg" alt="Security" /></a>
</p>

# AP Autopilot

Accounts-payable automation for Brazilian companies. AI reads invoices, rules catch fraud, people approve only the exceptions, and every AI decision is regression-tested in CI.

## Try it with your own invoice

The [live demo](https://matfsouza.github.io/ap-autopilot/) runs entirely in your browser, with nothing to sign up for. Pick a profile (analyst, manager or director) and upload the XML of a real NF-e, or download one of the two sample files from the upload area.

The demo reads that file for real, with the same parser the API uses: issuer, CNPJ, number, items, total, due dates. Then the same rules run on it. A wrong check digit in the CNPJ or the chave de acesso fails, a supplier outside the registry is flagged, the same invoice sent twice is caught as a duplicate, and the amount decides who has to approve it. From there you can follow it to payment, reconciliation and the audit trail. A DANFE PDF with a text layer is read through its chave de acesso.

What the demo does not do: photos and scanned PDFs need the AI model, a paid service that runs apart in the full system, so in the demo that reading is simulated and the invoice says so. Data lives only in your tab and no money moves. [docs/demo.md](docs/demo.md) lists what is real and what is simulated, check by check.

## The problem

Every company pays suppliers. Today a finance analyst opens email, types invoice data into a spreadsheet, checks it against the purchase order, chases an approval over chat, schedules the payment and, at month end, matches every bank-statement line to an invoice by hand.

It is slow, repetitive and risky: a typo becomes a late fee, a resent email becomes a **duplicate payment**, and a tampered boleto sends money to a **fraudster**.

## How it works

<p align="center">
  <img src="docs/readme/how-it-works.webp" alt="Three steps: an invoice arrives as XML, PDF or a boleto photo; 15 checks run on it; under R$ 5k it is approved and paid with no one involved." />
</p>

<details>
<summary>The pipeline in detail</summary>

```mermaid
flowchart LR
    A[Email / upload / NF-e XML] --> B[Extract<br/>XML parser or LLM]
    B --> C[Validate<br/>CNPJ · duplicates · 3-way match · fraud]
    C --> D{Needs a human?}
    D -- no --> E[Auto-approve]
    D -- yes --> F[Approval in Slack<br/>by approval limit]
    E --> G[Pay on the due date<br/>through a payment provider]
    F --> G
    G --> H[Reconcile with bank statement]
    H --> I[(Tamper-evident audit log)]
```

</details>

## Fraud stops before the payment

<p align="center">
  <img src="docs/readme/fraud.webp" alt="Fraud stops here: the invoice list filtered to blocked invoices, each one showing why, such as a boleto paying a third party or a possible duplicate." />
</p>

Each invoice goes through 15 checks before anyone sees it: boleto beneficiary against the supplier's CNPJ, _linha digitável_ check digits, Pix key ownership, changed bank details, duplicates and a three-way match against the purchase order and goods receipt. A blocked invoice always says which check failed.

## The right approver, every time

<p align="center">
  <img src="docs/readme/approvals.webp" alt="The right approver, every time: the approvals queue, where invoices above the manager's limit go to the director." />
</p>

Under R$ 5.000 an invoice is approved automatically. Above that it goes to whoever can approve the amount: a manager up to R$ 50.000, a director up to R$ 500.000. Whoever registered the invoice, or changed the supplier's bank account, can never approve it, whatever their role.

## An audit log you can trust

<p align="center">
  <img src="docs/readme/audit.webp" alt="An audit log you can trust: the audit trail after an event was edited in the database, flagged at exactly that event." />
</p>

Every step writes its reason to an audit log where each event carries the hash of the one before it. Change an event in the database and verification fails at exactly that event. The demo has a button that does this, so you can watch it break.

## Paid on the due date, never twice

On the due date the worker sends the payment to a provider: a boleto is paid by its _linha digitável_, anything else goes out as a transfer to the supplier's account. The provider confirms by a signed webhook (or the worker asks it, if the webhook never comes), and only then the invoice is marked paid. Every attempt carries an idempotency key, so a retry or a replayed webhook can never pay twice. A refused payment shows the reason and can be sent again by someone with the right approval limit.

Two providers ship today: a fake one, used by the tests and the demo, and [Stark Bank](docs/payments.md), built for its sandbox, which moves no real money.

## More screens

<p>
  <img src="docs/screenshots/invoice-review-dark.jpg" alt="Invoice under review in the dark theme, with the extracted fields next to the document and a low-confidence due date highlighted" width="49%" />
  <img src="docs/screenshots/reconciliation.jpg" alt="Bank reconciliation: statement lines matched to paid invoices" width="49%" />
</p>

| Capability                     | How                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Reads any invoice**          | NF-e XML parsed deterministically; PDFs and images extracted by an LLM with a **confidence score per field**                       |
| **Catches fraud**              | Boleto beneficiary vs. supplier CNPJ, _linha digitável_ check digits, Pix key ownership, changed bank details, new-supplier alerts |
| **Enforces internal controls** | Three-way match (PO × invoice × goods receipt), approval limits per role, segregation of duties                                    |
| **Never pays twice**           | Idempotent, durable workflows (Temporal) and idempotency keys at the payment provider                                              |
| **Explains every decision**    | Each step writes its reason to a hash-chained, tamper-evident audit log                                                            |
| **Gets better on its own**     | Every human correction becomes a regression test in [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci)                    |

## What works today

- Locally, end to end: upload, extraction, checks, approval, payment through the fake provider or the Stark Bank sandbox ([docs/payments.md](docs/payments.md)), then reconciliation with an OFX statement.
- The live demo runs in the browser with no backend. It reads uploaded NF-e XML for real and simulates the AI reading of photos and scanned PDFs.
- Nothing is hosted yet: the production stack is ready to deploy ([docs/deploy.md](docs/deploy.md)).
- There is no self-service sign-up: companies and users come from the seed script.
- The sandbox moves no real money, and the Stark Bank provider has so far been tested against recorded responses, not a live sandbox run.

See the [roadmap](docs/roadmap.md) for what's next.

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
| Unit, integration and e2e tests    | 620+ unit (plus 225 in the Python extractor), 137 integration against a real Postgres and Temporal's test server, 49 Playwright end-to-end |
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
