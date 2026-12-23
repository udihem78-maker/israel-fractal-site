import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  outputDir: "./test-results",
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4179",
    browserName: "chromium",
    acceptDownloads: true,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  webServer: {
    command: "pnpm exec vite --config e2e/vite.config.ts",
    url: "http://127.0.0.1:4179",
    reuseExistingServer: false,
  },
});
