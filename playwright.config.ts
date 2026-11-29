import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright e2e for the add flow (§5.1). The dev server is booted on a
 * non-default port so it never clashes with a running `pnpm dev`. Everything
 * runs offline against fixtures — no API keys required (§7).
 */
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm dev --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/add`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Supplement label lookups answer from saved labels, never the network,
    // and label photos are read from fixtures, never by a signed-in Claude Code.
    env: { ...(process.env as Record<string, string>), LABEL_DATABASE: "fixtures", LABEL_READER: "off" },
  },
});
