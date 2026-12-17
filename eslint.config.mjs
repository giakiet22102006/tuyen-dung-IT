import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
    "drizzle/**",
    "public/**",
    ".agents/**",
    ".archify/**",
  ]),
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: false }],
      "max-depth": ["error", 4],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    files: ["src/db/seed/**/*.ts"],
    rules: {
      "no-console": "off",
    },
  },
]);
