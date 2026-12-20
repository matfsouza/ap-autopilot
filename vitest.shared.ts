import { fileURLToPath } from "node:url";

const src = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

// Point workspace packages at their sources so tests never run against a stale dist/.
export const workspaceAliases = {
  "@ap/domain": src("domain"),
  "@ap/blobs": src("blobs"),
  "@ap/telemetry": src("telemetry"),
  "@ap/db/testing": fileURLToPath(new URL("./packages/db/src/testing.ts", import.meta.url)),
  "@ap/db": src("db"),
  "@ap/workflows/client": fileURLToPath(
    new URL("./services/workflows/src/client.ts", import.meta.url),
  ),
  "@ap/workflows": fileURLToPath(new URL("./services/workflows/src/index.ts", import.meta.url)),
};
