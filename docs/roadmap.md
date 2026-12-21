# Roadmap

Each phase ends with something that works end-to-end and can be demoed. A phase is done only when its acceptance criteria pass in CI.

## Phase 0 — Foundations ✅

- [x] Architecture document and first ADRs
- [x] Monorepo tooling (npm workspaces, TypeScript, ESLint, Prettier, Vitest)
- [x] Docker Compose: PostgreSQL + Temporal dev server
- [x] CI pipeline: format, lint, typecheck, test + coverage on every PR
- [x] First domain rules: money in centavos (ADR 0004) and CNPJ validation incl. the 2026 alphanumeric format

## Phase 1 — Walking skeleton (weeks 1–2) ✅

- [x] Upload a PDF or NF-e XML in the dashboard
- [x] NF-e XML parser (deterministic)
- [x] Extractor service: PDF → structured fields with confidence
- [x] Invoice appears in the dashboard with extracted fields

**Acceptance:** uploading 10 sample invoices shows all of them with correct fields.

## Phase 2 — Rules and approvals (weeks 3–4) ✅

- [x] Domain package: CNPJ, duplicates, three-way match, approval limits, segregation of duties
- [x] Temporal workflow per invoice with the full state machine
- [x] Slack approval with buttons; reminders and escalation timers
- [x] Hash-chained audit log + verifier

**Acceptance:** sending the same invoice twice never creates two payments (tested); an over-limit invoice cannot be approved by an analyst (tested).

## Phase 3 — AI quality gate (weeks 5–6)

- [x] agent-eval-ci v1 (see `../agent-eval-ci`); v0.1.0 runs on every PR
- [ ] 100 eval scenarios for extraction and decisions (34 today: 19 extraction, 15 triage)
- [x] CI blocks PRs that lower accuracy (pass rates compared with `evals/baseline.json`)

**Acceptance:** a deliberately worse prompt fails CI with a readable report.

## Phase 4 — Fraud, payments and reconciliation (weeks 7–8) ✅

- [x] Boleto linha digitável validation and beneficiary check
- [x] Pix key and bank-detail change alerts
- [x] Payment providers behind one interface: a fake one by default and the Stark Bank sandbox ([ADR 0011](adr/0011-payment-providers-and-webhooks.md), [payments](payments.md))
- [x] Signed payment webhooks, stored once, with polling when a webhook never comes
- [x] Refused payments land in `payment_failed` and can be sent again under the approval rules
- [x] OFX import and automatic reconciliation

**Acceptance:** all fraud scenarios in the eval suite are blocked.

## Phase 5 — Production grade (weeks 9–10) ✍️ _(current)_

- [x] Terraform for an Oracle Cloud Always Free VM, production compose, GHCR release images ([deploy guide](deploy.md))
- [ ] Hosted: the deploy is prepared but has not been run, and no release tag has been pushed yet
- [ ] Deploy on merge (AWS optional)
- [x] OpenTelemetry + Grafana dashboards, SLO tracking
- [x] k6 load test script (`infra/k6/upload.js`)
- [ ] k6 results from the deployed VM in README
- [x] Threat model, secret scanning, dependency scanning
- [ ] Self-service sign-up, company creation and user invites (tenants and users come from the seed script today)
- [ ] Live run against the Stark Bank sandbox (tested with recorded responses so far)
- [ ] Real money movement: Stark Bank production, with alerts for payments stuck in `processing` and a daily sweep of undelivered webhook events

## Phase 6 — Flywheel and polish (weeks 11–12)

- [x] Human corrections exported as eval cases (`npm run export:evals`, run by hand)
- [ ] Model cascade
- [x] Cost tracking per invoice (LLM tokens and cost stored and shown on the dashboard)
- [x] Public demo with seeded data ([GitHub Pages](https://matfsouza.github.io/ap-autopilot/), in the browser against a mocked API)
- [x] Short demo video (34 seconds)
- [x] Runbook (backups, restore, upgrades, rollback and troubleshooting in the [deploy guide](deploy.md))
