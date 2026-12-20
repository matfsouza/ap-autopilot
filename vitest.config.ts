import { defineConfig } from "vitest/config";
import { workspaceAliases } from "./vitest.shared.js";

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: workspaceAliases },
        test: {
          name: "node",
          include: ["packages/**/*.test.ts", "services/**/*.test.ts", "evals/**/*.test.ts"],
          exclude: ["**/node_modules/**", "**/dist/**", "**/*.int.test.ts"],
        },
      },
      "apps/web",
    ],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**", "apps/web/src/**"],
      exclude: ["apps/web/src/mocks/**", "**/*.test.{ts,tsx}"],
      thresholds: {
        "packages/domain/src/**": { statements: 95, branches: 95, functions: 95, lines: 95 },
      },
    },
  },
});
