import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("login and every application route are accessible", async ({ page }) => {
  await page.goto("/");
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, "login").toEqual([]);
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "a11y-token",
        user: {
          id: 1,
          name: "Example User",
          email: "finance.user@company.local",
        },
        companies: [
          {
            id: "C-1001",
            legal_name: "Prime Ledger Private Limited",
            trade_name: "Prime Ledger",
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
            legal_name: "Prime Ledger Private Limited",
            trade_name: "Prime Ledger",
            gstin: "27AAAAA0000A1Z5",
          },
        ],
      }),
    });
  });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Finance workspace" }),
  ).toBeVisible();

  for (const route of [
    "/dashboard",
    "/prototypes/invoices",
    "/prototypes/receipts",
    "/prototypes/executive",
    "/_design",
    "/audit",
    "/members",
  ]) {
    await page.goto(route);
    await expect(page.locator("main")).toBeVisible();
    results = await new AxeBuilder({ page }).analyze();
    expect(results.violations, route).toEqual([]);
  }
});
