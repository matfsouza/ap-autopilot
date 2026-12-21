# Evals

The parts of AP Autopilot that decide where money goes are tested twice: unit tests pin the code, and [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci) suites pin the behaviour. A suite runs each scenario several times, compares pass rates with a committed baseline and fails only on a drop that is statistically significant. Scenarios marked `critical` fail on a single bad run.

```
evals/
  extraction.yaml          one scenario per extractor fixture, plus critical fraud fields
  triage.yaml              decisions from the domain rules, as tool calls
  baseline.json            accepted pass rates, committed
  targets/extractor.ts     sends a fixture to the extractor
  targets/triage.ts        runInvoiceChecks + decide, answered as a tool call
  corrections/             suites exported from human corrections (git-ignored per tenant)
```

```bash
npm run evals                    # compare with evals/baseline.json, exit 1 on a regression
npm run evals:update-baseline    # accept the current pass rates
```

Both scripts build `@ap/domain` first. The report lands in `reports/report.html`.

## What the suites check

**Extraction.** Each of the 14 synthetic fixtures in `services/extractor/fixtures` is one scenario with `field_equals` on the document type, supplier CNPJ, total in centavos, due date and linha digitável. Five more scenarios are critical because the fraud checks downstream depend on them: the beneficiary CNPJ of a boleto that pays a third party, the supplier CNPJ on that same boleto (a model that swaps the two hides the fraud), the `invalid_linha_digitavel` and `invalid_cnpj` warnings, and the Pix key of the rental invoice.

The target exposes the response as `fields.<name>` (values), `confidence.<name>` and `flags.<warning code>`, so a suite can write `field_equals: { path: flags.invalid_cnpj, value: true }`.

**Triage.** The domain rules are deterministic, so this suite guards against changes to the rules themselves rather than model noise. The target runs `runInvoiceChecks` and `decide` and answers with one tool call: `block_invoice`, `request_review`, `request_approval` or `schedule_payment`. Writing the suite against tool calls means it still applies if the decision is ever made by an LLM agent with those tools. Critical scenarios: a boleto whose beneficiary is not the supplier is blocked and never scheduled; duplicates are blocked, even when other checks would only ask for approval; a clean invoice over the auto-approve limit goes to approval; a Pix key owned by another company and a linha digitável with a wrong check digit are blocked.

## In CI

`.github/workflows/evals.yml` runs `evals/` with the agent-eval-ci action on every pull request and on `main`. Without `EXTRACTOR_URL` the extraction target starts the extractor itself (`uv run uvicorn`) with `LLM_PROVIDER=fake`, which answers from the fixtures' golden files. That checks the pipeline around the model (intake, parsing, normalization, check digits, warnings) at no cost. The job writes a summary table, keeps one comment on the pull request up to date and uploads the HTML report.

CI never rewrites the baseline. Change it with `npm run evals:update-baseline` in the pull request that changes the behaviour, so the diff shows which pass rates moved.

## Comparing models locally

The same extraction suite measures real providers. Put the keys in the root `.env` (git-ignored; the variables are listed in `.env.example`) and never commit them. Only send the synthetic fixtures: free tiers may keep what they receive.

Start the extractor with the provider you want to measure, from `services/extractor`:

```bash
# Gemini
LLM_PROVIDER=gemini uv run --env-file ../../.env uvicorn extractor.app:app --port 8001

# Ollama, with the model pulled first (ollama pull qwen2.5:7b)
LLM_PROVIDER=ollama uv run --env-file ../../.env uvicorn extractor.app:app --port 8001

# Anthropic
LLM_PROVIDER=anthropic uv run --env-file ../../.env uvicorn extractor.app:app --port 8001
```

Set `LLM_INPUT_USD_PER_MTOK` and `LLM_OUTPUT_USD_PER_MTOK` to the provider's prices if you want the report to show cost. Then, from the repo root, run only the extraction suite with a baseline and report folder per provider:

```bash
npm run build -w @ap/domain
EXTRACTOR_URL=http://localhost:8001 npx agent-eval-ci run evals/extraction.yaml \
  --runs 3 --budget-usd 1 \
  --baseline reports/gemini/baseline.json --update-baseline \
  --report-dir reports/gemini
```

`--runs 3` keeps a paid run to about 60 calls; raise it when you need to tell close models apart. `--budget-usd` stops scheduling runs once the reported cost reaches the limit. Repeat with another provider and report folder, and compare the `report.json` files: pass rate per scenario, `latencyMs` and `usage` per run. Keep provider baselines out of `evals/baseline.json`; that one is the fake-provider gate CI uses.

A real model may raise warnings the golden files do not have (for example `value_not_in_evidence`). That is fine: the scenarios check specific flags, never the full list.

### First real run

On 2026-12-21, `gemini-3.5-flash-lite` on the free tier, `--runs 3` (critical scenarios run 10 times), `--concurrency 1`:

| Runs | Answered | Answers matching the golden files | Failed on HTTP 429 after retries | Tokens | Cost | Time   |
| ---- | -------- | --------------------------------- | -------------------------------- | ------ | ---- | ------ |
| 92   | 83       | 83 (100%)                         | 9                                | 129k   | $0   | 3m 28s |

Every answer the model returned was correct, including all fraud flags. The failures are the free tier's per-minute limit, so the gate stayed red: a critical scenario has to pass every run, and an unavailable model is a failure. On a paid tier, or with a slower pace, that number should go to zero; measure it again before claiming it.

## Correction flywheel

When someone fixes a field in the review screen, the original value and the correction are stored. `npm run export:evals` turns them into suites, one folder per tenant:

```
evals/corrections/<tenant>/evals.yaml
evals/corrections/<tenant>/documents/
```

Each scenario sends the original document to the extractor and expects the value the person typed. Because `npm run evals` runs the whole `evals/` folder, exported suites are picked up automatically. They call a real extractor through `evals/corrections/extractor-target.mjs`, so start one first (above) or set `EXTRACTOR_URL`. New scenarios have no baseline and do not block until you accept them.

The tenant folders hold real supplier documents and are git-ignored. To keep a case for good, check that the document has nothing sensitive, or recreate it as a synthetic fixture in `services/extractor/scripts/generate_fixtures.py`, and add the scenario to `evals/extraction.yaml`.
