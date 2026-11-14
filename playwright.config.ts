import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "workflow.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3100",
    headless: true,
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node tests/mock-openai.mjs",
      url: "http://127.0.0.1:3101/health",
      reuseExistingServer: false,
    },
    {
      command:
        "npm run db:migrate && npm run db:seed && npm run start -- --port 3100",
      url: "http://127.0.0.1:3100/login",
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        DATABASE_URL: "file:./integration.db",
        NEXTAUTH_URL: "http://127.0.0.1:3100",
        NEXTAUTH_SECRET: "local-integration-test-secret-not-for-use",
        OPENAI_API_KEY: "local-mock-key",
        OPENAI_BASE_URL: "http://127.0.0.1:3101/v1",
        OPENAI_MODEL: "nvidia/nemotron-3.5-bolt-e4b",
        LLM_TIMEOUT_MS: "10000",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
