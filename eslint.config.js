import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "**/.next/**"] },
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
);
