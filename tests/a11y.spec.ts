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
  await page.route("**/api/v1/financial-years**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [] }),
    });
  });
  await page.route("**/api/v1/accounts**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [],
        current_page: 1,
        last_page: 1,
        total: 0,
      }),
    });
  });
  await page.route("**/api/v1/journals**", async (route) => {
    const url = new URL(route.request().url());
    const isDetail = url.pathname !== "/api/v1/journals";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        isDetail
          ? {
              data: {
                id: "a11y-journal",
                financial_year_id: "a11y-year",
                entry_date: "2026-04-02T00:00:00.000Z",
                reference: null,
                narration: "Accessibility journal",
                status: "draft",
                total_debit: "100.00",
                total_credit: "100.00",
                lines: [
                  {
                    id: "a11y-line-1",
                    account_id: "a11y-account-1",
                    debit: "100.00",
                    credit: "0.00",
                  },
                  {
                    id: "a11y-line-2",
                    account_id: "a11y-account-2",
                    debit: "0.00",
                    credit: "100.00",
                  },
                ],
              },
            }
          : {
              data: [],
              current_page: 1,
              last_page: 1,
              per_page: 25,
              total: 0,
            },
      ),
    });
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
  "/invoices",
  "/invoices/new",
  "/invoices/fake-doc-1",
  "/invoices/fake-doc-1/edit",
  "/accounting",
  "/accounting/journals",
  "/accounting/journals/new",
  "/accounting/journals/a11y-journal",
  "/accounting/journals/a11y-journal/edit",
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
  "/admin/financial-years",
  "/admin/roles",
  "/money/receipts",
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
    });
  }
}
