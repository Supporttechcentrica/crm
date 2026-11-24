import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Theme = "light" | "dark";

async function checkAccessibility(page: Page, route: string, theme: Theme) {
  await expect(page.locator("main h1")).toBeVisible();
  await page.waitForTimeout(150);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, `${route} in ${theme} theme`).toEqual([]);
}

async function preparePage(page: Page, theme: Theme, authenticate: boolean) {
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "authenticated",
        access_token: "a11y-token",
        user: {
          id: 1,
          name: "Example User",
          email: "finance.user@company.local",
        },
        companies: [
          {
            id: "C-1001",
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27AAAAA0000A1Z5",
          },
        ],
      }),
    });
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: 1,
          name: "Example User",
          email: "finance.user@company.local",
          last_login_at: "2026-11-16T10:00:00Z",
        },
        companies: [
          {
            id: "C-1001",
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27AAAAA0000A1Z5",
          },
        ],
      }),
    });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    await route.fulfill({ status: 204 });
  });

  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/");
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page
    .getByRole("menuitemradio", {
      name: theme === "dark" ? "Dark" : "Light",
    })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

  if (authenticate) {
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
  }
}

const routes = [
  "/login",
  "/dashboard",
  "/sales/documents",
  "/sales/documents/new",
  "/sales/documents/fake-doc-1",
  "/sales/documents/fake-doc-1/edit",
  "/accounting",
  "/masters/parties",
  "/masters/parties/new",
  "/masters/parties/fake-party-1",
  "/masters/items",
  "/masters/items/new",
  "/masters/items/fake-item-1",
  "/masters/items/fake-item-1/edit",
  "/masters/reference-data",
  "/masters/data-exchange",
  "/admin/team",
  "/admin/roles",
  "/prototypes/invoices",
  "/prototypes/invoices/new",
  "/prototypes/receipts",
  "/prototypes/executive",
  "/prototypes/system-states",
  "/_design",
  "/audit",
  "/members",
];

for (const route of routes) {
  for (const theme of ["light", "dark"] as const) {
    test(`${route} ${theme}`, async ({ page }) => {
      await preparePage(page, theme, route !== "/login");
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      await checkAccessibility(page, route, theme);

      if (route === "/prototypes/system-states") {
        const screens = [
          "session-ended",
          "forbidden",
          "not-found",
          "permissions-unavailable",
          "rate-limited",
          "api-unreachable",
          "idle-warning",
        ];
        for (const screen of screens) {
          await page.getByLabel("System screen preview").selectOption(screen);
          await checkAccessibility(page, `${route} ${screen}`, theme);
        }
      }

      if (route === "/prototypes/receipts") {
        const receiptStates = page.getByRole("group", {
          name: "Preview receipts state",
        });
        await receiptStates.getByRole("button", { name: "Loading" }).click();
        await checkAccessibility(page, "receipts loading", theme);
        await receiptStates.getByRole("button", { name: "Empty" }).click();
        await checkAccessibility(page, "receipts empty", theme);
        await receiptStates.getByRole("button", { name: "Error" }).click();
        await checkAccessibility(page, "receipts error", theme);
        await page.getByRole("button", { name: "Retry" }).click();

        await page.getByLabel("Amount (Rs)").fill("150000.00");
        await page
          .getByRole("button", { name: "Allocate oldest first" })
          .click();
        await checkAccessibility(page, "receipts advance", theme);
        await page.getByLabel("Amount (Rs)").fill("100000.00");
        await checkAccessibility(page, "receipts over-allocation", theme);
        await page.getByLabel("Amount (Rs)").fill("150000.00");
        await page.getByRole("button", { name: "Save receipt" }).click();
        await checkAccessibility(page, "receipt save confirmation", theme);
        await page.getByRole("button", { name: "Review receipt" }).click();
      }

      if (route === "/prototypes/invoices/new") {
        await page
          .getByRole("combobox", { name: "Customer" })
          .selectOption("sample-customer-01");
        await page.getByRole("button", { name: "Add line" }).click();
        await page.getByLabel("Item 1").fill("Sample consulting service");
        await page.getByLabel("Rate 1", { exact: true }).fill("100.00");
        await checkAccessibility(page, "invoice builder intra-state", theme);
        await page
          .getByRole("combobox", { name: "Customer" })
          .selectOption("sample-customer-02");
        await checkAccessibility(page, "invoice builder inter-state", theme);
      }
    });
  }
}
