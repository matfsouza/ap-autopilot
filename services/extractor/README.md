# extractor

Takes a PDF or image of a Brazilian payable (DANFE, NFS-e, boleto or a plain invoice) and returns the fields the AP workflow needs: supplier CNPJ, number, dates, total, linha digitável, Pix key and line items. Each field comes with a confidence score and the text it was read from.

The model only proposes values. Before anything goes back to the caller, deterministic checks run on top of the answer (CNPJ and boleto check digits, totals against line items, the boleto's encoded amount and due date against what the model read). A failed check never rewrites a value. It caps the confidence and adds a warning, and the API sends the invoice to a human.

NF-e XML never comes here. It is signed and structured, so the API parses it directly ([ADR 0003](../../docs/adr/0003-deterministic-first-llm-second.md)).

## Running it

You need [uv](https://docs.astral.sh/uv/).

```bash
cd services/extractor
uv sync
uv run uvicorn extractor.app:app --port 8001 --reload
```

or, from the repo root, with Docker:

```bash
docker compose -f infra/docker-compose.yml up extractor
```

Then:

```bash
curl -F "file=@fixtures/danfe/simple.pdf;type=application/pdf" http://localhost:8001/v1/extract
```

Out of the box the provider is `fake`, which answers from the golden files in `fixtures/`. Nothing leaves your machine and no key is needed.

## Providers

Pick one with `LLM_PROVIDER` ([ADR 0005](../../docs/adr/0005-provider-agnostic-llm.md)). Settings are read from the environment or from a `.env` file in this folder.

| Provider    | What it sends                                                     | Settings                                                                                                                                |
| ----------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `fake`      | Nothing. Looks the file up by sha256 in `FAKE_FIXTURES_DIR`       | `FAKE_FIXTURES_DIR` (default `fixtures`)                                                                                                |
| `gemini`    | The file inline, `responseSchema` for JSON output                 | `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`)                                                                      |
| `ollama`    | The PDF's text layer (pypdf), or the image for vision models      | `OLLAMA_BASE_URL`, `OLLAMA_MODEL` (default `qwen2.5:7b`)                                                                                |
| `anthropic` | The file as a document/image block, `output_config.format` schema | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), `ANTHROPIC_VERSION` (default `2026-10-21`, same as agent-eval-ci) |

Other settings:

| Variable                                            | Default    | Notes                                                 |
| --------------------------------------------------- | ---------- | ----------------------------------------------------- |
| `MAX_UPLOAD_BYTES`                                  | `10485760` | Enforced while the body is read, not only by header   |
| `MAX_PDF_PAGES`                                     | `20`       | Longer PDFs get a 422 before any provider call        |
| `PROVIDER_TIMEOUT_SECONDS`                          | `60`       | Read timeout; connecting has 5 s                      |
| `PROVIDER_MAX_RETRIES`                              | `2`        | Only timeouts, connection errors, 408/409/429/5xx/529 |
| `LLM_INPUT_USD_PER_MTOK`, `LLM_OUTPUT_USD_PER_MTOK` | `0`        | Used to fill `usage.cost_usd`                         |
| `LOG_LEVEL`                                         | `INFO`     | Logs are JSON lines                                   |

API keys go in request headers only, never in URLs, and never show up in logs or error messages. A paid provider without its key refuses to start.

Free tiers may keep what you send to train models. Only send the synthetic fixtures, never real invoices.

## API

`GET /healthz` returns `{"status": "ok", "provider": "fake"}`.

`POST /v1/extract` takes one multipart field, `file`: PDF, PNG or JPEG, up to 10 MB. The type is taken from the file's magic bytes; a file whose bytes disagree with its declared type is refused.

```json
{
  "document_type": "boleto",
  "provider": "gemini",
  "model": "gemini-3.5-flash-lite",
  "prompt_version": "extract-v1",
  "fields": {
    "supplier_cnpj": {
      "value": "48173926000105",
      "confidence": 0.97,
      "evidence": "CNPJ 48.173.926/0001-05"
    },
    "total_centavos": { "value": 115000, "confidence": 0.98, "evidence": "R$ 1.150,00" },
    "due_date": { "value": "2027-01-18", "confidence": 0.95, "evidence": "18/01/2027" },
    "pix_key": { "value": null, "confidence": 0, "evidence": null }
  },
  "items": [],
  "warnings": [
    {
      "code": "beneficiary_differs_from_supplier",
      "field": "beneficiary_cnpj",
      "message": "boleto beneficiary is not the supplier"
    }
  ],
  "usage": { "input_tokens": 1830, "output_tokens": 410, "cost_usd": 0.0 },
  "latency_ms": 2140
}
```

`fields` always has all ten keys: `supplier_cnpj`, `supplier_name`, `invoice_number`, `series`, `issue_date`, `due_date`, `total_centavos`, `linha_digitavel`, `beneficiary_cnpj`, `pix_key`. Money is integer centavos, dates are `YYYY-MM-DD`, CNPJs are 14 characters with no punctuation (letters allowed, for the alphanumeric format). A missing field is `value: null, confidence: 0`.

Errors share one shape, `{"code", "message", "retryable"}`:

| Status | Code                     | When                                                               |
| ------ | ------------------------ | ------------------------------------------------------------------ |
| 400    | `bad_request`            | No `file` field, more than one file                                |
| 413    | `payload_too_large`      | Over `MAX_UPLOAD_BYTES`                                            |
| 415    | `unsupported_media_type` | Not PDF/PNG/JPEG, or content does not match the declared type      |
| 422    | `unreadable_document`    | Empty, encrypted, malformed, too many pages, scanned PDF on ollama |
| 502    | `provider_error`         | The model call failed; `retryable` says whether to try again       |

The OpenAPI spec is at `/docs` while the service runs.

### Warnings

| Code                                | Effect on confidence                                 |
| ----------------------------------- | ---------------------------------------------------- |
| `invalid_cnpj`                      | that CNPJ capped at 0.3                              |
| `invalid_linha_digitavel`           | linha capped at 0.3                                  |
| `value_not_in_evidence`             | total capped at 0.5                                  |
| `total_differs_from_items`          | total capped at 0.5                                  |
| `total_differs_from_boleto`         | total capped at 0.5                                  |
| `due_date_differs_from_boleto`      | due date capped at 0.5                               |
| `beneficiary_differs_from_supplier` | none, the API blocks it                              |
| `item_arithmetic`                   | none                                                 |
| `incomplete_item`                   | the item is dropped                                  |
| `unparseable_value`                 | the field becomes missing                            |
| `filled_from_boleto`                | total or due date taken from a valid linha digitável |

## Layout

```
src/extractor/
  app.py           routes, error handlers, lifespan
  documents.py     magic-byte sniffing, PDF checks, text extraction
  postprocess.py   normalization and the checks above
  cnpj.py          check digits, numeric and alphanumeric
  boleto.py        linha digitável parsing (FEBRABAN mod 10 / mod 11)
  prompts.py       the prompt, versioned
  llm_schema.py    JSON schema every provider answers with
  providers/       fake, gemini, ollama, anthropic, retrying HTTP client
scripts/
  generate_fixtures.py
fixtures/          14 synthetic PDFs, each with a .expected.json
```

## Fixtures

The PDFs in `fixtures/` are drawn by `scripts/generate_fixtures.py` with reportlab. Companies, CNPJs and amounts are made up; CNPJs and boleto lines have valid check digits unless a scenario breaks them on purpose. Each PDF has a golden `<name>.expected.json` with the ideal extraction, a short `scenario` and the `expected_warnings`.

Regenerate after changing the script:

```bash
uv run python scripts/generate_fixtures.py
```

The test suite fails if the committed files differ from a fresh run, if a golden evidence string is not printed in its PDF, or if a fixture sent through the API raises different warnings than its golden file lists.

## Checks

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy --strict src scripts
uv run pytest --cov
```

CI runs these on Python 3.12 and 3.14, then builds the image and extracts a fixture through it. Provider tests mock HTTP with pytest-httpx; no test needs network or a key.
