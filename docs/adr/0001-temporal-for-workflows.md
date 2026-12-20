# ADR 0001 — Use Temporal for invoice workflows

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

An invoice goes through many steps (extract → validate → approve → pay → reconcile) that can take minutes to days, call unreliable external services (LLM, Receita, Slack, bank) and must **never pay twice**. A process crash or a retried request in the middle of this must not lose progress or duplicate a side effect.

## Options considered

1. **Plain job queue (e.g. BullMQ/SQS) + status column in the database.** Simple to start, but retries, timeouts, timers ("remind in 24 h"), and "resume where we stopped" must all be hand-built. Bugs here cause exactly the duplicates we must avoid.
2. **Cron jobs polling the database.** Easy, but slow, hard to reason about under concurrency, and timers are imprecise.
3. **Temporal (durable execution).** The workflow is ordinary code; Temporal persists every completed step and replays it after a crash. Retries, timeouts and long timers are built in. Workflow ids are unique, which gives deduplication for free.

## Decision

Use **Temporal**, one workflow per invoice, with workflow id = invoice dedupe key.

## Consequences

- ✅ Crash-safe by design; retries with backoff are configuration, not code.
- ✅ Approval reminders/escalations are a single `sleep(24h)` in workflow code.
- ✅ Duplicate emails cannot start a second workflow.
- ⚠️ One more piece of infrastructure (Temporal server). Mitigation: dev server in Docker Compose locally, Temporal Cloud or self-hosted in production.
- ⚠️ Workflow code must be deterministic (no `Date.now()`, no random, no I/O inside workflows — only in activities). Enforced by Temporal's SDK sandbox and code review.
