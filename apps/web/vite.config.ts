import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { msw } from "msw/vite";
import { defineConfig, loadEnv, type Plugin, type UserConfig } from "vite";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Production builds get a strict CSP meta tag. Dev is left alone because
 * Vite injects inline styles and an HMR client there.
 */
function contentSecurityPolicy(apiOrigin: string | undefined): Plugin {
  const connect = ["'self'", apiOrigin].filter(Boolean).join(" ");
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "worker-src 'self'",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
  return {
    name: "ap:csp",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: policy },
        injectTo: "head-prepend",
      },
    ],
  };
}

/** Preloads the interface face so the first paint doesn't swap fonts mid-read. */
function preloadInterfaceFont(): Plugin {
  let base = "/";
  return {
    name: "ap:preload-font",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml(_html, ctx) {
      const file = Object.keys(ctx.bundle ?? {}).find((name) =>
        /inter-latin-wght-normal-[\w-]+\.woff2$/.test(name),
      );
      if (!file) return [];
      return [
        {
          tag: "link",
          attrs: {
            rel: "preload",
            href: `${base}${file}`,
            as: "font",
            type: "font/woff2",
            crossorigin: "",
          },
          injectTo: "head",
        },
      ];
    },
  };
}

export function createViteConfig(mode: string): UserConfig {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const apiOrigin = env.VITE_API_URL ? new URL(env.VITE_API_URL).origin : undefined;
  return {
    base: process.env.BASE_PATH ?? "/",
    plugins: [
      react(),
      tailwindcss(),
      contentSecurityPolicy(apiOrigin),
      preloadInterfaceFont(),
      mode === "demo" ? msw() : null,
    ],
    resolve: {
      alias: {
        "@": fromHere("./src"),
        // Only the pure modules: the package barrel also exports node-only NF-e signature code.
        "@ap/domain/money": fromHere("../../packages/domain/src/money.ts"),
        "@ap/domain/cnpj": fromHere("../../packages/domain/src/cnpj.ts"),
        "@ap/domain/check-result": fromHere("../../packages/domain/src/check-result.ts"),
        // Loaded only when the demo reads an uploaded NF-e, so they stay out of the first load.
        "@ap/domain/nfe": fromHere("../../packages/domain/src/nfe.ts"),
        "@ap/domain/checks": fromHere("../../packages/domain/src/checks.ts"),
        "@ap/domain/decision": fromHere("../../packages/domain/src/decision.ts"),
        "@ap/domain/chave-acesso": fromHere("../../packages/domain/src/chave-acesso.ts"),
        "@ap/domain/dedupe": fromHere("../../packages/domain/src/dedupe.ts"),
        "@ap/domain/decimal": fromHere("../../packages/domain/src/decimal.ts"),
        "@ap/domain/calendar": fromHere("../../packages/domain/src/calendar.ts"),
        "@ap/domain/boleto": fromHere("../../packages/domain/src/boleto.ts"),
      },
    },
    build: {
      target: "es2023",
      sourcemap: true,
      manifest: true,
    },
  };
}

export default defineConfig(({ mode }) => createViteConfig(mode));
