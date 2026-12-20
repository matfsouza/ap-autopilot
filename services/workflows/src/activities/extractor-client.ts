import { ApplicationFailure } from "@temporalio/activity";
import { z } from "zod";
import type { Extraction } from "./extraction.js";

const Field = z.object({
  value: z.union([z.string(), z.number(), z.null()]),
  confidence: z.number().min(0).max(1),
  evidence: z.string().nullable(),
});

const ExtractResponse = z.object({
  document_type: z.string(),
  provider: z.string(),
  model: z.string(),
  prompt_version: z.string().optional(),
  fields: z.record(z.string(), Field),
  items: z.array(
    z.object({
      description: z.string(),
      quantity: z.number().nonnegative(),
      unit_price_centavos: z.number().int().nonnegative(),
      total_centavos: z.number().int().nonnegative(),
    }),
  ),
  usage: z.object({ cost_usd: z.number().nonnegative() }).partial().optional(),
  warnings: z
    .array(
      z.object({ code: z.string(), field: z.string().nullable().optional(), message: z.string() }),
    )
    .optional(),
});

const ExtractorError = z.object({ code: z.string(), message: z.string(), retryable: z.boolean() });

export interface ExtractorClient {
  extract(document: Buffer, mime: string, fileName: string): Promise<Extraction>;
}

export class HttpExtractorClient implements ExtractorClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 120_000,
  ) {}

  async extract(document: Buffer, mime: string, fileName: string): Promise<Extraction> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(document)], { type: mime }), fileName);
    const res = await fetch(new URL("/v1/extract", this.baseUrl), {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const body: unknown = await res.json().catch(() => null);

    if (!res.ok) {
      const error = ExtractorError.safeParse(body);
      const message = error.success
        ? `${error.data.code}: ${error.data.message}`
        : `extractor answered ${res.status}`;
      // Bad documents will not get better on retry; outages might.
      if (error.success && !error.data.retryable) {
        throw ApplicationFailure.nonRetryable(message, "ExtractionRejected");
      }
      throw new Error(message);
    }

    const parsed = ExtractResponse.parse(body);
    return {
      fields: Object.entries(parsed.fields).map(([name, f]) => ({
        name,
        value: f.value,
        confidence: f.value === null ? 0 : f.confidence,
        evidence: f.evidence,
        source: "llm" as const,
      })),
      items: parsed.items.map((item, i) => ({
        code: `L${i + 1}`,
        description: item.description,
        quantity: item.quantity,
        unitPriceCentavos: item.unit_price_centavos,
        totalCentavos: item.total_centavos,
      })),
      costMicroUsd: Math.round((parsed.usage?.cost_usd ?? 0) * 1_000_000),
    };
  }
}
