import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "demo.spec.ts",
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: "http://127.0.0.1:4176",
    viewport: { width: 390, height: 844 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        isMobile: true,
        hasTouch: true,
        viewport: { width: 360, height: 780 },
      },
    },
  ],
  globalSetup: "./preview.ts",
});
