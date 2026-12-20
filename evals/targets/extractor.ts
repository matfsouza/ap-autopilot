import { readFile } from "node:fs/promises";
import { z } from "zod";
import { extractorBaseUrl } from "./local-extractor.ts";

const FIXTURES = new URL("../../services/extractor/fixtures/", import.meta.url);

// Fixture paths only, so a suite cannot read arbitrary files.
export const ExtractionInput = z.strictObject({
  fixture: z.string().regex(/^[a-z]+\/[a-z0-9-]+\.pdf$/, "expected <type>/<name>.pdf"),
});

const Field = z.object({
  value: z.union([z.string(), z.number(), z.null()]),
  confidence: z.number(),
});

const ExtractResponse = z.object({
  document_type: z.string(),
  provider: z.string(),
  model: z.string(),
  prompt_version: z.string(),
  fields: z.record(z.string(), Field),
  warnings: z.array(z.object({ code: z.string() })),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cost_usd: z.number(),
  }),
});

const ErrorBody = z.object({ code: z.string(), message: z.string() }).partial();

export class ExtractorCallError extends Error {
  override name = "ExtractorCallError";
}

export interface ExtractionOutput {
  readonly document_type: string;
  readonly provider: string;
  readonly model: string;
  readonly prompt_version: string;
  /** Field name to value, so suites can write `fields.total_centavos`. */
  readonly fields: Readonly<Record<string, string | number | null>>;
  /** Field name to confidence. */
  readonly confidence: Readonly<Record<string, number>>;
  /** Warning code to `true`, so suites can write `flags.invalid_cnpj`. */
  readonly flags: Readonly<Record<string, true>>;
}

export function toOutput(body: unknown): {
  output: ExtractionOutput;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
} {
  const parsed = ExtractResponse.parse(body);
  const entries = Object.entries(parsed.fields);
  return {
    output: {
      document_type: parsed.document_type,
      provider: parsed.provider,
      model: parsed.model,
      prompt_version: parsed.prompt_version,
      fields: Object.fromEntries(entries.map(([name, field]) => [name, field.value])),
      confidence: Object.fromEntries(entries.map(([name, field]) => [name, field.confidence])),
      flags: Object.fromEntries(parsed.warnings.map((warning) => [warning.code, true as const])),
    },
    usage: {
      inputTokens: parsed.usage.input_tokens,
      outputTokens: parsed.usage.output_tokens,
      costUsd: parsed.usage.cost_usd,
    },
  };
}

/** agent-eval-ci module target: sends one fixture to `POST /v1/extract`. */
export default async function extract(input: unknown, { signal }: { signal: AbortSignal }) {
  const { fixture } = ExtractionInput.parse(input);
  const data = await readFile(new URL(fixture, FIXTURES));
  const form = new FormData();
  form.append("file", new Blob([data], { type: "application/pdf" }), fixture.split("/").at(-1));

  const response = await fetch(`${await extractorBaseUrl()}/v1/extract`, {
    method: "POST",
    body: form,
    signal,
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const error = ErrorBody.safeParse(body);
    const code = error.success ? (error.data.code ?? "error") : "error";
    throw new ExtractorCallError(`extractor answered ${response.status}: ${code}`);
  }
  return toOutput(body);
}
