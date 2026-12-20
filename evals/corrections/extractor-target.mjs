// agent-eval-ci target for the suites in this folder: sends the stored
// document to the extractor and returns its fields as plain values, so
// `field_equals: { path: fields.total_centavos }` compares what a person typed.
import { readFile } from "node:fs/promises";

const base = new URL("./", import.meta.url);
const extractorUrl = process.env.EXTRACTOR_URL ?? "http://localhost:8001";

export default async function extract(input, { signal }) {
  const data = await readFile(new URL(input.document, base));
  const form = new FormData();
  form.append("file", new Blob([data], { type: input.mime }), input.document.split("/").at(-1));

  const response = await fetch(`${extractorUrl}/v1/extract`, {
    method: "POST",
    body: form,
    signal,
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(`extractor answered ${response.status}: ${body.code ?? "error"}`);

  const fields = Object.fromEntries(
    Object.entries(body.fields).map(([name, f]) => [name, f.value]),
  );
  return {
    output: { fields, prompt_version: body.prompt_version, model: body.model },
    usage: { costUsd: body.usage?.cost_usd ?? 0 },
  };
}
