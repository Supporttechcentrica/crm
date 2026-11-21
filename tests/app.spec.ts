import { expect, test, type Page } from "@playwright/test";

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
          },
          {
            id: "C-101",
            legal_name: "Example Company Two",
            trade_name: "Example Company Two",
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
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27AAAAA0000A1Z5",
          },
          {
            id: "C-101",
            legal_name: "Example Company Two",
            trade_name: "Example Company Two",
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
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("finance-crm:token")),
    )
    .toBe("e2e-token");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
}

async function signOut(page: Page) {
  await page.locator(".user-menu summary").click();
  await page.getByRole("button", { name: "Sign out" }).click();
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
    "sample data only",
  );

  await page.locator(".company-switcher select").selectOption("C-101");
  await expect(page.locator(".company-switcher select")).toHaveValue("C-101");

  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "sample data only",
  );
  await page.getByRole("link", { name: "Receipts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Receipts" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("sample data only");
  await page.getByRole("link", { name: "Executive view" }).click();
  await expect(
    page.getByRole("heading", { name: "Executive view" }),
  ).toBeVisible();
  await expect(page.getByRole("note")).toContainText("sample data only");

  await page.clock.fastForward(30 * 60 * 1000);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
  await expect(page).toHaveURL(/returnTo=%2Fprototypes%2Fexecutive/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Executive view" }),
  ).toBeVisible();
});

test("invoice prototype filters, builds a sample invoice, and confirms issue", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "sample data only",
  );

  await page.getByRole("button", { name: "Issued 16" }).click();
  await expect(page.getByText("Showing 1-16 of 16")).toBeVisible();
  await page.getByRole("button", { name: "All 48" }).click();
  await page.getByRole("link", { name: "New invoice" }).click();
  await expect(
    page.getByRole("heading", { name: "New invoice" }),
  ).toBeVisible();
  await expect(page.locator(".prototype-banner")).toContainText(
    "sample data only",
  );

  await page
    .getByRole("combobox", { name: "Customer" })
    .selectOption("sample-customer-01");
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByLabel("Item 1").fill("Sample consulting service");
  await page.getByLabel("Rate 1", { exact: true }).fill("100.00");
  const summary = page.getByRole("complementary", {
    name: "Invoice summary",
  });
  await expect(summary.getByText("CGST", { exact: true })).toBeVisible();
  await expect(summary.getByText("SGST", { exact: true })).toBeVisible();
  await expect(summary.getByText("₹ 118.00", { exact: true })).toBeVisible();

  await page
    .getByRole("combobox", { name: "Customer" })
    .selectOption("sample-customer-02");
  await expect(summary.getByText("IGST", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Issue", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Corrections use credit notes.",
  );
  await page.getByRole("button", { name: "Confirm issue" }).click();
  await expect(page.getByText("Status: Issued")).toBeVisible();
  await expect(
    page.getByText("Invoice number: assigned by server"),
  ).toBeVisible();
});

test("receipt allocation creates an advance, blocks over-allocation, and confirms save", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Receipts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Receipts" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("sample data only");
  await expect(
    page.getByRole("group", { name: "Preview receipts state" }),
  ).toBeVisible();

  await page.getByLabel("Amount (Rs)").fill("150000.00");
  await page.getByRole("button", { name: "Allocate oldest first" }).click();
  await expect(page.getByRole("status")).toContainText(
    "This amount will be held as an advance on the customer's account.",
  );
  await expect(page.getByText("₹ 46,400.01", { exact: true })).toBeVisible();

  await page.getByLabel("Amount (Rs)").fill("100000.00");
  await expect(page.getByRole("alert")).toContainText(
    "Allocated amount exceeds the receipt by Rs 3,599.99.",
  );
  await expect(
    page.getByRole("button", { name: "Save receipt" }),
  ).toBeDisabled();

  await page.getByLabel("Amount (Rs)").fill("150000.00");
  await page.getByRole("button", { name: "Save receipt" }).click();
  await expect(
    page.getByRole("dialog", { name: "Save this receipt?" }),
  ).toContainText("Nothing is saved in this prototype.");
  await page.getByRole("button", { name: "Confirm save" }).click();
  await expect(
    page.getByText("Receipt number: assigned by server"),
  ).toBeVisible();
});

test("receipt entry and confirmation are keyboard operable", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/prototypes/receipts");

  const customer = page.getByLabel("Customer");
  await customer.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");

  const amount = page.getByLabel("Amount (Rs)");
  await amount.focus();
  await page.keyboard.type("150000.00");
  const allocate = page.getByRole("button", { name: "Allocate oldest first" });
  await allocate.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "advance on the customer's account",
  );

  const save = page.getByRole("button", { name: "Save receipt" });
  await save.focus();
  await page.keyboard.press("Enter");
  const cancel = page.getByRole("button", { name: "Review receipt" });
  const confirm = page.getByRole("button", { name: "Confirm save" });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Receipt number: assigned by server"),
  ).toBeVisible();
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
  const expandButton = page.getByRole("button", { name: "Expand sidebar" });
  await expect(expandButton).toHaveAttribute("aria-expanded", "false");
  await expandButton.click();
  await expect(page.locator(".app-shell")).not.toHaveClass(/is-collapsed/);
});

test("dashboard preview exposes loading, empty and recoverable error states", async ({
  page,
}) => {
  await signIn(page);
  const states = page.getByRole("group", { name: "Preview dashboard state" });

  await states.getByRole("button", { name: "Loading" }).click();
  await expect(page.getByText("Loading dashboard sample data.")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Dashboard content" }),
  ).toHaveAttribute("aria-busy", "true");

  await states.getByRole("button", { name: "Empty" }).click();
  await expect(
    page.getByText("No finance activity is available for this period."),
  ).toBeVisible();

  await states.getByRole("button", { name: "Error" }).click();
  await expect(
    page.getByText("Dashboard sample data could not be loaded."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).first().click();
  await expect(
    page.getByRole("heading", { name: "Receivables ageing" }),
  ).toBeVisible();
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
  await page.goto("/prototypes/invoices?status=draft#builder");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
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
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});
