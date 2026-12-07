/// <reference types="node" />

import { defineConfig } from "@playwright/test";
import { env } from "node:process";

export default defineConfig({
  testDir: "./tests",
  reporter: "line",
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    headless: true,
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    timeout: 120000,
    reuseExistingServer: !env.CI,
    env: {
      VITE_USE_MOCK_API: "true",
      // Any accidental real call fails loudly instead of reaching production.
      VITE_API_BASE_URL: "http://127.0.0.1:9/api/v1/",
    },
  },
});
