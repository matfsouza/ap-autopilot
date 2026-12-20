# ADR 0003 — Deterministic parsing first, LLM only where needed

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

LLMs can read almost any document, but they are probabilistic, cost money per call and can be wrong with high confidence. Many Brazilian invoices (NF-e) are already structured, signed XML.

## Decision

1. NF-e XML is parsed **deterministically** and its signature and _chave de acesso_ are verified. No LLM involved.
2. The LLM is used only for unstructured documents (PDF, images, service invoices, boletos).
3. Every LLM-extracted field carries `confidence` and `evidence` (the source text). Low-confidence fields go to human review instead of being trusted.
4. All money and identifier checks (amounts, CNPJ, linha digitável) are re-validated by deterministic code after extraction. The LLM proposes; rules dispose.

## Consequences

- ✅ The most common case is free, instant and 100% accurate.
- ✅ LLM mistakes on critical fields are caught by check digits and cross-checks.
- ✅ Every AI decision is explainable through its evidence.
- ⚠️ Two extraction paths to maintain. Mitigation: both produce the same `ExtractedInvoice` type and are tested by the same eval suite.
