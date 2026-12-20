# ADR 0007 — Fastify, zod and a generated OpenAPI document

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The API is the only door into the system: the dashboard, Slack and the inbound-email webhook all go through it. Every request body, query string and response needs validation, and the dashboard needs types that match what the server really sends. Writing the same shape three times (validator, TypeScript type, API docs) is how they drift apart.

## Options considered

1. **Express + hand-written validation.** Familiar, but slow, no built-in schemas, and the docs would be written by hand.
2. **NestJS.** Batteries included, but decorators and DI containers add a lot of framework for a service this size.
3. **Fastify + zod via `fastify-type-provider-zod`.** One zod schema per route gives runtime validation, the handler's TypeScript types and the OpenAPI document.

## Decision

Fastify 5 with zod 4 schemas on every route. `@fastify/swagger` turns them into `services/api/openapi.json`, which is committed. CI regenerates it and fails if the committed file is stale, so the contract the web app consumes is always the one the server enforces.

Errors are RFC 9457 problem documents (`application/problem+json`) with a stable `type` URN, so clients can branch on `type` instead of parsing messages.

## Consequences

- One source of truth per route; the dashboard generates its client types from the committed document.
- A response that does not match its schema fails loudly in tests instead of leaking extra fields.
- Changing an endpoint shows up as a diff in `openapi.json` during review.
- We depend on a community type provider. It is small and maintained, and swapping it would only touch the app bootstrap.
