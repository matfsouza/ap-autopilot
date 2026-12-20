import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "services/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**"],
    },
  },
});
