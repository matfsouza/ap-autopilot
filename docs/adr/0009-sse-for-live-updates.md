# ADR 0009 — Server-sent events fed by Postgres NOTIFY

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The dashboard shows invoices moving through the pipeline while the worker processes them. Status changes come from several writers: the API (uploads, corrections), the Temporal worker (extraction, validation, payment) and occasionally a person fixing data by hand. The browser only needs to hear about them; it never sends anything back on the same channel.

## Options considered

1. **Polling.** Simple, but either slow to show changes or wasteful, and every open tab hits the database.
2. **WebSockets.** Two-way, which we do not need. Needs its own auth handshake, CSRF story and proxy configuration.
3. **Server-sent events.** One-way over plain HTTP. `EventSource` reconnects on its own, sends cookies, and goes through the same CORS, auth and rate limiting as every other route.

For the source of events: having each writer publish to a broker means every code path has to remember to do it. A trigger on `invoices` cannot be forgotten.

## Decision

`GET /api/v1/events` is an SSE stream. Migration `0006` adds a trigger that calls `pg_notify('invoice_status', …)` on insert and on every status change. Each API process opens one `LISTEN` connection (lazily, on the first subscriber) and fans notifications out to that tenant's open streams. Payloads carry the tenant id, which is checked before delivery and stripped before sending.

Streams end after the access-token lifetime, so a revoked session cannot listen forever; `EventSource` reconnects with the refreshed cookie. A heartbeat comment every 20 seconds keeps proxies from closing idle connections, and a client that stops reading is dropped instead of buffering without limit.

## Consequences

- No broker to run. NOTIFY is delivered on commit, so a rolled-back change is never announced.
- Notifications sent while an API process is down are lost. The dashboard refetches on reconnect, so it only uses events as a hint to refresh, never as the source of truth.
- NOTIFY payloads are limited to 8 KB; ours are under 200 bytes.
- Several API replicas each hold one extra connection. Past a few dozen replicas this would want a dedicated fan-out service.
