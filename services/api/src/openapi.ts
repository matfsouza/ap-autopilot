import { buildApp } from "./app.js";
import { testDeps } from "./test/deps.js";

/** Builds the app without touching the network and returns its OpenAPI document. */
export async function buildOpenApiDocument(): Promise<unknown> {
  const app = await buildApp(testDeps());
  await app.ready();
  const doc = app.swagger();
  await app.close();
  return doc;
}
