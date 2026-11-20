import { defineConfig } from "@playwright/test";
import baseConfig from "./playwright.config";

export default defineConfig({
  ...baseConfig,
  testDir: "./scripts",
  testMatch: "invoice-screenshots.spec.ts",
});
