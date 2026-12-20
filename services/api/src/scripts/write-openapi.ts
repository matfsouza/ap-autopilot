import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildOpenApiDocument } from "../openapi.js";

const target = fileURLToPath(new URL("../../openapi.json", import.meta.url));
const json = `${JSON.stringify(await buildOpenApiDocument(), null, 2)}\n`;

if (process.argv.includes("--check")) {
  const current = await readFile(target, "utf8").catch(() => "");
  if (current.replace(/\r\n/g, "\n") !== json) {
    console.error("openapi.json is out of date. Run: npm run openapi -w @ap/api");
    process.exit(1);
  }
  console.log("openapi.json is up to date");
} else {
  await writeFile(target, json);
  console.log(`wrote ${target}`);
}
