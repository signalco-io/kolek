import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4051";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 25000,
  use: { baseURL, browserName: "chromium", trace: "retain-on-failure" },
  webServer: { command: "pnpm start", url: baseURL, reuseExistingServer: false },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: "phone",
      use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
    },
  ],
});
