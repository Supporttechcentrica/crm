import { expect, test, type Page } from "@playwright/test";

async function mockLogin(page: Page) {
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "e2e-token",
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
          {
            id: "C-101",
            legal_name: "North Gate Traders",
            trade_name: "North Gate",
            gstin: "27BBBBB0000A1Z5",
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
          {
            id: "C-101",
            legal_name: "North Gate Traders",
            trade_name: "North Gate",
            gstin: "27BBBBB0000A1Z5",
          },
        ],
      }),
    });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    await route.fulfill({ status: 204 });
  });
}

async function signIn(page: Page) {
  await mockLogin(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Finance workspace" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("finance-crm:token")),
    )
    .toBe("e2e-token");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
}

test("login, company switch, prototypes, idle timeout, and session end", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-13T10:00:00Z") });
  await signIn(page);

  await page.getByLabel("Company").selectOption("C-101");
  await expect(page.locator(".sidebar-footer")).toContainText("North Gate");

  await page.getByRole("link", { name: "Invoices" }).click();
  await expect(
    page.getByRole("heading", { name: "Invoice prototype" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Receipts" }).click();
  await expect(
    page.getByRole("heading", { name: "Receipt allocation" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Executive view" }).click();
  await expect(
    page.getByRole("heading", { name: "Executive dashboard" }),
  ).toBeVisible();

  await page.clock.fastForward(30 * 60 * 1000);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Finance workspace" }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(/returnTo=%2Fprototypes%2Fexecutive/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Executive dashboard" }),
  ).toBeVisible();
});

test("sign out clears the authenticated route", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("direct navigation to a forbidden company-members route fails closed", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/members");
  await expect(page.getByRole("alert")).toContainText(
    "You do not have access to this feature.",
  );
});

test("login returns to the sanitized requested route", async ({ page }) => {
  await mockLogin(page);
  await page.goto("/prototypes/invoices?status=draft#builder");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Invoice prototype" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/prototypes\/invoices\?status=draft#builder$/);
});

test("a stale session token cannot render authenticated content after reload", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ message: "Unauthenticated" }),
    });
  });
  await page.goto("/login");
  await page.evaluate(() => {
    sessionStorage.setItem("finance-crm:token", "garbage-token");
    window.history.replaceState({}, "", "/dashboard");
  });
  await page.reload();

  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Finance workspace" }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard$/);
  expect(
    await page.evaluate(() => sessionStorage.getItem("finance-crm:token")),
  ).toBeNull();
});

test("signed-out invoice route returns after login; hostile returnTo falls back", async ({
  page,
}) => {
  await mockLogin(page);
  await page.goto("/invoices");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Finvoices$/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Invoice prototype" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/invoices$/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/login?returnTo=%2F%2Fevil.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Finance workspace" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});
