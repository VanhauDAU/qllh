import { defineConfig, devices } from "@playwright/test";
const port = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://localhost:${port}`;
export default defineConfig({
  testDir: "./tests/e2e",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: `pnpm --filter @qllh/web exec next ${process.env.E2E_USE_BUILD ? "start" : "dev"} --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    env: { M05_QUIZ_CLASS_IDS: "*" },
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
