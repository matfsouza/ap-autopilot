import { defineConfig } from "vitest/config";
import { workspaceAliases } from "./vitest.shared.js";

// Needs Postgres (and Temporal for workflow tests): npm run dev:infra
export default defineConfig({
  resolve: { alias: workspaceAliases },
  test: {
    include: ["packages/**/*.int.test.ts", "services/**/*.int.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
