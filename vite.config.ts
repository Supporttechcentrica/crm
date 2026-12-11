import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET } = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react()],
    server: {
      proxy: API_PROXY_TARGET
        ? {
          "/api": {
            target: API_PROXY_TARGET,
            changeOrigin: true,
          },
          "/storage": {
            target: API_PROXY_TARGET,
            changeOrigin: true,
          },
        }
        : undefined,
    },
    test: {
      include: ["src/**/*.{test,spec}.{ts,tsx}"],
      exclude: ["node_modules", "dist", "tests/**"],
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      testTimeout: 15000,
      hookTimeout: 15000,
      pool: "vmThreads",
      coverage: {
        provider: "v8",
        reporter: ["text", "html", "lcov"],
        include: ["src/**/*.{ts,tsx,mjs}"],
        exclude: [
          "src/test/**",
          "src/**/__mocks__/**",
          "src/main.tsx",
          "src/**/*.test.{ts,tsx}",
          "src/**/*.spec.{ts,tsx}",
        ],
        thresholds: {
          statements: 80,
          branches: 80,
          functions: 80,
          lines: 80,
          "src/shared/api/**": {
            lines: 90,
            branches: 90,
          },
          "src/features/auth/**": {
            lines: 90,
            branches: 90,
          },
          "src/features/session/**": {
            lines: 90,
            branches: 90,
          },
          server: {
            host: "0.0.0.0",
            port: Number(process.env.PORT) || 5173,
            strictPort: true,
          },
          "src/shared/permissions.ts": {
            lines: 90,
            branches: 90,
          },
          "src/shared/lib/money.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/**": {
            lines: 90,
            branches: 90,
          },
          "src/features/admin/teamRolesDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/admin/teamRolesLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/admin/teamRolesMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/admin/TeamRolesPage.tsx": {
            lines: 85,
            branches: 85,
          },
          "src/features/masters/*DataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/PartyPages.tsx": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/partyMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/dataExchangeLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/dataExchangeDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/masters/dataExchangeMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/sales/salesDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/sales/salesSchemas.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/sales/salesLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/sales/salesMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/sales/SalesPages.tsx": {
            lines: 85,
            branches: 85,
          },
          "src/features/sales/salesOutputLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/accounting/journalDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/accounting/journalMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/accounting/journalSchemas.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/accounting/journalLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/accounting/JournalPages.tsx": {
            lines: 85,
            branches: 85,
          },
          "src/features/sales/salesConversionLogic.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/payments/paymentDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/payments/paymentSchemas.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/payments/paymentMockDataSource.ts": {
            lines: 90,
            branches: 90,
          },
          "src/features/payments/ReceiptsPages.tsx": {
            lines: 85,
            branches: 85,
          },
          "src/features/masters/DataExchangePage.tsx": {
            lines: 85,
            branches: 85,
          },
        },
      },
    },
    build: {
      chunkSizeWarningLimit: 1000,
    },
  };
});
