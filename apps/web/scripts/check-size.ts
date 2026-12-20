import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

interface ManifestChunk {
  file: string;
  isEntry?: boolean;
  imports?: string[];
  css?: string[];
}

type Manifest = Record<string, ManifestChunk>;

const BUDGET = { js: 120 * 1024, css: 20 * 1024 };
const dist = join(import.meta.dirname, "..", "dist");
const manifest = JSON.parse(readFileSync(join(dist, ".vite", "manifest.json"), "utf8")) as Manifest;

function gzipSize(file: string): number {
  return gzipSync(readFileSync(join(dist, file)), { level: 9 }).length;
}

function collectInitial(): { js: Set<string>; css: Set<string> } {
  const js = new Set<string>();
  const css = new Set<string>();
  const visit = (key: string) => {
    const chunk = manifest[key];
    if (!chunk || js.has(chunk.file)) return;
    js.add(chunk.file);
    chunk.css?.forEach((file) => css.add(file));
    chunk.imports?.forEach(visit);
  };
  Object.entries(manifest)
    .filter(([, chunk]) => chunk.isEntry)
    .forEach(([key]) => visit(key));
  return { js, css };
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const { js, css } = collectInitial();
const jsTotal = [...js].reduce((sum, file) => sum + gzipSize(file), 0);
const cssTotal = [...css].reduce((sum, file) => sum + gzipSize(file), 0);

console.log("Initial load (gzip)");
for (const file of [...js, ...css]) console.log(`  ${kb(gzipSize(file)).padStart(9)}  ${file}`);
console.log(`  JS  ${kb(jsTotal)} / ${kb(BUDGET.js)}`);
console.log(`  CSS ${kb(cssTotal)} / ${kb(BUDGET.css)}`);

if (jsTotal > BUDGET.js || cssTotal > BUDGET.css) {
  console.error("Bundle budget exceeded.");
  process.exit(1);
}
