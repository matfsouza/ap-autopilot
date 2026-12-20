# ADR 0005 — Provider-agnostic LLM layer

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Only document extraction needs an LLM (ADR 0003). LLM providers differ in price, quality, rate limits and data-usage terms, and all of them change over time. The project must run at zero cost during development, and the team must be able to switch providers without touching business code.

## Options considered

1. **Hard-code one provider SDK.** Fastest to start; switching later means rewriting extraction code and tests.
2. **Use a large third-party abstraction framework.** Adds a heavy dependency and hides behaviour we want to measure.
3. **A small internal `LlmProvider` interface** with one adapter per provider.

## Decision

Define a minimal interface in the extractor:

```python
class LlmProvider(Protocol):
    def extract(self, document: bytes, mime_type: str, schema: dict) -> ExtractionResult: ...
```

Adapters:

| Adapter  | Use                                                                 |
| -------- | ------------------------------------------------------------------- |
| `gemini` | Default for development (free tier, native PDF/image input)         |
| `ollama` | Offline fallback with a local open-weights model                    |
| `claude` | Optional, highest quality, paid                                     |
| `fake`   | Deterministic responses for unit and CI tests (no network, no cost) |

The provider is selected by configuration (`LLM_PROVIDER=gemini`). CI uses `fake` for unit tests; the eval suite (agent-eval-ci) runs real providers and **compares them on accuracy, latency and cost**, and that data drives the default choice.

## Consequences

- ✅ Zero cost in development and CI.
- ✅ No vendor lock-in; providers can be benchmarked side by side.
- ✅ Unit tests are fast and deterministic.
- ⚠️ Free tiers may use submitted data to improve the provider's models. Mitigation: only synthetic, fictitious documents are ever sent; no real personal or company data.
- ⚠️ Lowest-common-denominator interface. Mitigation: provider-specific options are allowed inside each adapter as long as the output type is the same.
