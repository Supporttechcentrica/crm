import { expect, test, type Page } from "@playwright/test";
import { dashboardSummaryFixture } from "../src/test/fixtures/dashboardSummary";

async function mockLogin(page: Page) {
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "authenticated",
        access_token: "e2e-token",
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
            permissions: ["sales.view", "sales.manage"],
          },
          {
            id: "C-101",
            legal_name: "Example Company Two",
            trade_name: "Example Company Two",
            gstin: "27BBBBB0000A1Z5",
            permissions: ["sales.view", "sales.manage"],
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
            permissions: ["sales.view", "sales.manage"],
          },
          {
            id: "C-101",
            legal_name: "Example Company Two",
            trade_name: "Example Company Two",
            gstin: "27BBBBB0000A1Z5",
            permissions: ["sales.view", "sales.manage"],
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
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("finance-crm:token")),
    )
    .toBe("e2e-token");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Example User" }).click();
  await page
    .getByRole("menu")
    .getByRole("button", { name: "Sign out" })
    .click();
}

test("theme control persists, follows System, and works on login", async ({
  page,
}) => {
  await mockLogin(page);
  await page.goto("/login");

  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "System" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("login, company switch, prototypes, idle timeout, and session end", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-13T10:00:00Z") });
  await signIn(page);
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );

  await page.getByRole("button", { name: /Switch company/ }).click();
  await page
    .getByRole("group", { name: "Companies" })
    .getByRole("button", { name: /Example Company Two/ })
    .click();
  await expect(
    page.getByRole("button", { name: /Example Company Two.*Switch company/ }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );
  await page.getByRole("link", { name: "Record Payment", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Record Payment" }),
  ).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );
  await page.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );

  await page.clock.fastForward(30 * 60 * 1000);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(/returnTo=%2Finsights/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();
});

test("the invoice workspace shows current document types and terms fields", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );

  await page.goto("/invoices/new?type=sales_invoice");
  await expect(
    page.getByRole("heading", { name: "Create tax invoice" }),
  ).toBeVisible();
  const documentType = page.getByRole("combobox", { name: "Document type" });
  await expect(documentType.locator("option")).toHaveCount(3);
  await expect(page.getByLabel("Payment terms")).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Terms and Conditions" }),
  ).toBeVisible();

  await documentType.selectOption("sales_quote");
  await expect(
    page.getByRole("heading", { name: "Create quotation" }),
  ).toBeVisible();
});

test("receipt entry creates an unallocated advance and confirms save", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Record Payment", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Record Payment" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Create Receipt" }).click();
  await expect(
    page.getByRole("heading", { name: "Create Receipt" }),
  ).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "Mock data. Nothing is saved.",
  );

  await page.getByRole("button", { name: "Show customer options" }).click();
  await page.getByRole("option", { name: "Acme Retail" }).click();
  await page.getByLabel("Amount (Rs)").fill("150000.00");
  await expect(
    page
      .getByRole("complementary", { name: "Receipt summary" })
      .getByRole("status"),
  ).toContainText(
    "This amount will be held as an advance on the customer's account.",
  );
  await page
    .getByRole("combobox", { name: /Deposit account/ })
    .selectOption("1000");
  await page.getByLabel("Reference").fill("E2E-RECEIPT-001");

  await page.getByRole("button", { name: "Save receipt" }).click();
  await expect(
    page.getByRole("dialog", { name: "Post receipt" }),
  ).toContainText("This posts the receipt to the ledger");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page).toHaveURL(/\/money\/receipts\/mock-receipt-\d+$/);
  await expect(page.getByRole("heading", { name: /^RC-/ })).toBeVisible();
});

test("receipt entry and confirmation are keyboard operable", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/money/receipts");
  await page.getByRole("link", { name: "Create Receipt" }).click();

  const customer = page.getByRole("combobox", {
    name: "Customer",
    exact: true,
  });
  const customerOptionsButton = page.getByRole("button", {
    name: "Show customer options",
  });
  await customerOptionsButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Acme Retail" })).toBeVisible();
  await customer.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(customer).toHaveValue("Acme Retail");

  const amount = page.getByLabel("Amount (Rs)");
  await amount.focus();
  await page.keyboard.type("150000.00");
  const allocate = page.getByRole("button", { name: "Allocate oldest first" });
  await allocate.focus();
  await page.keyboard.press("Enter");
  await expect(
    page
      .getByRole("complementary", { name: "Receipt summary" })
      .getByRole("status"),
  ).toContainText("advance on the customer's account");

  const depositAccount = page.getByRole("combobox", {
    name: /Deposit account/,
  });
  await depositAccount.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.getByLabel("Reference").fill("E2E-KEYBOARD-001");

  const save = page.getByRole("button", { name: "Save receipt" });
  await save.focus();
  await page.keyboard.press("Enter");
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  const confirm = page.getByRole("button", { name: "Confirm", exact: true });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/money\/receipts\/mock-receipt-\d+$/);
  await expect(page.getByRole("heading", { name: /^RC-/ })).toBeVisible();
});

test("sidebar collapses and supports arrow-key navigation", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Dashboard", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("link", { name: "Invoices", exact: true }),
  ).toBeFocused();

  await page.getByRole("button", { name: "Collapse menu" }).click();
  await expect(page.locator(".app-shell")).toHaveClass(/is-collapsed/);
  const expandButton = page.getByRole("button", { name: "Expand menu" });
  await expect(expandButton).toHaveAttribute("aria-expanded", "false");
  await expandButton.click();
  await expect(page.locator(".app-shell")).not.toHaveClass(/is-collapsed/);
});

test("live dashboard exposes loading, error retry, and empty activity states", async ({
  page,
}) => {
  let releaseInitialSummaries: (() => void) | null = null;
  let notifySummaryStarted: () => void = () => {};
  const summaryStarted = new Promise<void>((resolve) => {
    notifySummaryStarted = resolve;
  });
  const initialSummariesPending = new Promise<void>((resolve) => {
    releaseInitialSummaries = resolve;
  });
  let retryEnabled = false;

  await page.route("**/api/v1/dashboard/summary**", async (route) => {
    if (!retryEnabled) {
      notifySummaryStarted();
      await initialSummariesPending;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Dashboard service failed" }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(dashboardSummaryFixture("C-1001")),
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

  await signIn(page);
  await summaryStarted;
  await expect(page.locator(".dashboard-body[aria-busy='true']")).toBeVisible();
  releaseInitialSummaries?.();
  await expect(
    page.getByRole("heading", { name: "Dashboard unavailable" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    "The service is temporarily unavailable.",
  );
  retryEnabled = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByRole("heading", { name: "Total Revenue" }),
  ).toBeVisible();
  await expect(page.getByText("No activity for this period.")).toBeVisible();
});

test("sign out clears the authenticated route", async ({ page }) => {
  await signIn(page);
  await signOut(page);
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
  await page.goto("/invoices?status=draft#builder");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page).toHaveURL(/\/invoices\?status=draft#builder$/);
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
    page.getByRole("heading", { name: "Dashboard", exact: true }),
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
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page).toHaveURL(/\/invoices$/);

  await signOut(page);
  await page.goto("/login?returnTo=%2F%2Fevil.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});
