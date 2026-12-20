import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "**/.next/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "apps/web/public/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // ADR 0004: money is integer centavos. Ban parseFloat to avoid accidental float money math.
      "no-restricted-globals": [
        "error",
        {
          name: "parseFloat",
          message: "Money must be integer centavos (ADR 0004). Use parseBRL().",
        },
      ],
    },
  },
  {
    files: ["evals/**/*.mjs", "packages/*/test/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Document and user content must be rendered as text, never as HTML.",
        },
      ],
    },
  },
);
