import { defineConfig, devices } from "@playwright/test";

// `npm run test:e2e:dev` serves a development build from dist/e2e-dev, with Frond's development
// checks on; `npm run test:e2e` serves the production build in dist.
const dist = process.env.E2E_BUILD === "dev" ? "dist/e2e-dev" : "dist";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  use: { baseURL: "http://127.0.0.1:4197", trace: "retain-on-failure" },
  webServer: {
    command: `node ${dist}/backend/index.js`,
    port: 4197,
    reuseExistingServer: false,
    env: {
      B2B2X_ENABLED: "false",
      PORT: "4197",
      NODE_ENV: "development",
      APP_ORIGIN: "http://127.0.0.1:4197",
      DATABASE_URL: "",
      SESSION_SECRET: "",
    },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
});
