import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fromHere("./src"),
      "@ap/domain": fromHere("../../packages/domain/src/index.ts"),
    },
  },
  build: {
    target: "es2023",
    sourcemap: true,
  },
});
