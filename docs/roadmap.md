# Roadmap

Each phase ends with something that works end-to-end and can be demoed. A phase is done only when its acceptance criteria pass in CI.

## Phase 0 — Foundations ✍️ _(current)_

- [x] Architecture document and first ADRs
- [x] Monorepo tooling (npm workspaces, TypeScript, ESLint, Prettier, Vitest)
- [x] Docker Compose: PostgreSQL + Temporal dev server
- [x] CI pipeline: format, lint, typecheck, test + coverage on every PR
- [x] First domain rules: money in centavos (ADR 0004) and CNPJ validation incl. the 2026 alphanumeric format

## Phase 1 — Walking skeleton (weeks 1–2)

- [ ] Upload a PDF or NF-e XML in the dashboard
- [ ] NF-e XML parser (deterministic)
- [ ] Extractor service: PDF → structured fields with confidence
- [ ] Invoice appears in the dashboard with extracted fields

**Acceptance:** uploading 10 sample invoices shows all of them with correct fields.

## Phase 2 — Rules and approvals (weeks 3–4)

- [ ] Domain package: CNPJ, duplicates, three-way match, approval limits, segregation of duties
- [ ] Temporal workflow per invoice with the full state machine
- [ ] Slack approval with buttons; reminders and escalation timers
- [ ] Hash-chained audit log + verifier

**Acceptance:** sending the same invoice twice never creates two payments (tested); an over-limit invoice cannot be approved by an analyst (tested).

## Phase 3 — AI quality gate (weeks 5–6)

- [ ] agent-eval-ci v1 (see `../agent-eval-ci`)
- [ ] 100 eval scenarios for extraction and decisions
- [ ] CI blocks PRs that lower accuracy

**Acceptance:** a deliberately worse prompt fails CI with a readable report.

## Phase 4 — Fraud and reconciliation (weeks 7–8)

- [ ] Boleto linha digitável validation and beneficiary check
- [ ] Pix key and bank-detail change alerts
- [ ] OFX import and automatic reconciliation

**Acceptance:** all fraud scenarios in the eval suite are blocked.

## Phase 5 — Production grade (weeks 9–10)

- [x] Terraform for an Oracle Cloud Always Free VM, production compose, GHCR release images ([deploy guide](deploy.md))
- [ ] Deploy on merge (AWS optional)
- [x] OpenTelemetry + Grafana dashboards, SLO tracking
- [x] k6 load test script (`infra/k6/upload.js`)
- [ ] k6 results from the deployed VM in README
- [ ] Threat model, secret scanning, dependency scanning

## Phase 6 — Flywheel and polish (weeks 11–12)

- [ ] Human corrections exported as eval cases automatically
- [ ] Model cascade and cost tracking
- [ ] Public demo with seeded data, 60-second demo video, runbook
