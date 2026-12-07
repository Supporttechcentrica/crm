import { expect, test, type Locator, type Page } from "@playwright/test";
import { dashboardSummaryFixture } from "../src/test/fixtures/dashboardSummary";

async function mockAuthentication(page: Page) {
  await page.route("**/api/v1/dashboard/summary**", async (route) => {
    const url = new URL(route.request().url());
    const companyId = route.request().headers()["x-company-id"] ?? "SAMPLE-001";
    const summary = dashboardSummaryFixture(companyId);
    const fromDate = url.searchParams.get("from_date");
    const toDate = url.searchParams.get("to_date");
    if (fromDate && toDate) {
      summary.period = { from_date: fromDate, to_date: toDate };
      summary.as_of_date = toDate;
      summary.meta.from_date = fromDate;
      summary.meta.to_date = toDate;
      summary.meta.as_of_date = toDate;
      summary.metrics.billed_sales.value.amount = "2000.00";
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(summary),
    });
  });
  await page.route("**/api/v1/dashboard/recent-activity**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [], meta: { limit: 10 } }),
    });
  });
  await page.route("**/api/v1/financial-years**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
  await page.route("**/api/v1/sales/documents**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [], next_cursor: null }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "authenticated",
        access_token: "slice-f-e2e-token",
        user: {
          id: "sample-user",
          name: "Sample Operator",
          email: "operator@example.test",
        },
        companies: [
          {
            id: "SAMPLE-001",
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27SAMPLE0000A1Z5",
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
          id: "sample-user",
          name: "Sample Operator",
          email: "operator@example.test",
          last_login_at: "2026-11-16T10:00:00Z",
        },
        companies: [
          {
            id: "SAMPLE-001",
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27SAMPLE0000A1Z5",
          },
        ],
      }),
    });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    await route.fulfill({ status: 204 });
  });
}

async function signIn(page: Page, expectedHeading = "Dashboard") {
  await mockAuthentication(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: expectedHeading, exact: true }),
  ).toBeVisible();
}

async function tabTo(page: Page, locator: Locator) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (
      await locator.evaluate((element) => element === document.activeElement)
    ) {
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error("Keyboard navigation did not reach the expected control.");
}

test("returns a signed-out visit to invoices to the requested page after sign-in", async ({
  page,
}) => {
  await mockAuthentication(page);
  await page.goto("/invoices");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.locator("main h1")).toBeFocused();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Finvoices$/);
  await signIn(page, "Invoices");
  await expect(page).toHaveURL(/\/invoices$/);
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page).toHaveTitle("Invoices | Centrica One");
  await expect(page.locator("main h1")).toBeFocused();
});

test("completes the Insights period and invoice flow with the keyboard", async ({
  page,
}) => {
  await mockAuthentication(page);
  await page.goto("/");
  await expect(page.locator("main h1")).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.type("operator@example.test");
  await page.keyboard.press("Tab");
  await page.keyboard.type("sample-password");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continue" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  const executiveLink = page.getByRole("link", { name: "Insights" });
  await tabTo(page, executiveLink);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();

  const quarter = page.getByRole("button", { name: "This quarter" });
  await tabTo(page, quarter);
  await page.keyboard.press("Enter");
  await expect(quarter).toHaveAttribute("aria-pressed", "true");

  const quarterPeriod = page.locator(".ins-context dd").nth(2);
  await expect(quarterPeriod).toHaveText("01 Oct 2026 to 27 Nov 2026");
  const openInvoices = page.getByRole("link", {
    name: /Review overdue invoices/,
  });
  await tabTo(page, openInvoices);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
});

test("covers Insights period filtering and invoice navigation", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();
  await expect(page.locator("main h1")).toBeFocused();
  const period = page.locator(".ins-context dd").nth(2);
  await expect(period).toHaveText("01 Nov 2026 to 27 Nov 2026");
  await page.getByRole("button", { name: "This quarter" }).click();
  await expect(period).toHaveText("01 Oct 2026 to 27 Nov 2026");
  await page.getByRole("link", { name: /Review overdue invoices/ }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
});

test("keeps timestamps formatted and trading status chips within the allowed vocabulary", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);

  const routes = [
    ["/dashboard", "Dashboard", "Dashboard"],
    ["/invoices", "Invoices", "Invoices"],
    ["/invoices/new", "Create invoice", "Create tax invoice"],
    ["/money/receipts", "Record Payment", "Record Payment"],
    ["/prototypes/executive", "Insights", "Insights"],
    ["/_design", "Design system", "Design system"],
    ["/members", "Company members", "Company members"],
    ["/audit", "Audit trail", "Audit trail"],
  ] as const;
  for (const [route, title, heading] of routes) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: heading, level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveTitle(`${title} | Centrica One`);
    await expect(page.locator("main h1")).toBeFocused();
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toMatch(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

    const statusTexts = await page
      .locator(".invoice-status, .status-chip")
      .allTextContents();
    for (const status of statusTexts) {
      expect(status).not.toMatch(/\b(approved|posted|awaiting approval)\b/i);
    }
  }
});

test("keeps signed-in routes free of horizontal page overflow at 360px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const loginWidths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(loginWidths.document, "login overflows at 360px").toBeLessThanOrEqual(
    loginWidths.viewport,
  );
  await signIn(page);

  for (const route of [
    "/dashboard",
    "/invoices",
    "/invoices/new",
    "/money/receipts",
    "/prototypes/executive",
    "/_design",
    "/audit",
    "/members",
  ]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document, `${route} overflows at 360px`).toBeLessThanOrEqual(
      widths.viewport,
    );
  }
});
