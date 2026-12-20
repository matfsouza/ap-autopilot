# ADR 0002 — TypeScript for the core, Python for document extraction

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The system has a web dashboard, an API, workflows and a document-extraction step. Using one language everywhere is simpler; using the best tool per job can be more effective.

## Decision

- **TypeScript** for the dashboard, API, workflows and domain rules. One language across front and back, shared types between them, and first-class Temporal SDK.
- **Python** only for the extractor service. PDF/image tooling (pdfplumber, PyMuPDF, OCR) and LLM tooling are strongest in Python.
- The two talk over a small, versioned HTTP contract (OpenAPI), so either side can change internally without breaking the other.

## Consequences

- ✅ Business rules live in one typed codebase and are shared with the UI.
- ✅ Extraction uses the best ecosystem for documents.
- ⚠️ Two toolchains in CI. Mitigation: the extractor is small and isolated, with its own Dockerfile and test job.
