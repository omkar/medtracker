import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Vitest for the domain layer (schemas, fixtures, normalization). Node env,
 * globals on, `@` → src to mirror the app's tsconfig path alias. Playwright e2e
 * lives under e2e/ and is excluded here so `pnpm test` stays fast and offline.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
