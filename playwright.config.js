// playwright.config.js
const { defineConfig, devices } = require("@playwright/test");

const E2E_PORT = Number(process.env.E2E_PORT || 3100);
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

module.exports = defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "Desktop Chrome",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: "Mobile Chrome",
      testMatch: /01-public-browse\.spec\.js/,
      use: {
        ...devices["Pixel 5"],
      },
    },
  ],
  webServer: {
    command: "node e2e/test-server.js",
    url: `${BASE_URL}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: process.env.CI ? 120_000 : 60_000,
    env: {
      E2E_PORT: String(E2E_PORT),
    },
  },
});
