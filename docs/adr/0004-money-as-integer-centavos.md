# ADR 0004 — Represent money as integer centavos

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Floating-point numbers cannot represent most decimal fractions exactly: in JavaScript, `0.1 + 0.2 === 0.30000000000000004`. In a payments system, rounding errors accumulate and break reconciliation.

## Decision

All amounts are stored and computed as **integers in centavos** (`R$ 1.150,00` → `115000`), using `bigint` in PostgreSQL. Conversion to and from display format happens only at the edges (UI, parsers). Percent tolerances (three-way match) are computed with integer arithmetic.

## Consequences

- ✅ Exact sums; reconciliation matches to the centavo.
- ✅ A lint rule and a branded `Centavos` type make accidental float math a compile error.
- ⚠️ Slightly more conversion code at the edges.
