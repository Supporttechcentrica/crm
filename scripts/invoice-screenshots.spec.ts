import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const;
const screenshotDirectory = join(process.cwd(), "docs", "screenshots");

async function mockAuthentication(page: Page) {
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "authenticated",
        access_token: "invoice-screenshot-token",
        user: {
          id: 1,
          name: "Example User",
          email: "finance.user@company.local",
        },
        companies: [
          {
            id: "SAMPLE-001",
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
        },
        companies: [
          {
            id: "SAMPLE-001",
            legal_name: "Sample Company Pvt Ltd",
            trade_name: "Sample Company",
            gstin: "27AAAAA0000A1Z5",
          },
        ],
      }),
    });
  });
}

async function fillSampleInvoice(page: Page, customerId: string) {
  await page
    .getByRole("combobox", { name: "Customer" })
    .selectOption(customerId);
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByLabel("Item 1").fill("Sample consulting service");
  await page.getByLabel("HSN/SAC 1").fill("9983");
  await page.getByLabel("Quantity 1").fill("1");
  await page.getByLabel("Rate 1", { exact: true }).fill("12500.00");
  await page.getByLabel("Discount % 1").fill("5");
}

test("capture invoice states at the required viewports and themes", async ({
  browser,
}) => {
  test.setTimeout(900_000);
  mkdirSync(screenshotDirectory, { recursive: true });

  for (const theme of ["light", "dark"] as const) {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        colorScheme: theme,
        viewport,
      });
      const page = await context.newPage();
      await mockAuthentication(page);
      await page.goto("/");
      const resolution = `${viewport.width}x${viewport.height}`;
      const capture = async (name: string) => {
        await page.screenshot({
          path: join(screenshotDirectory, `${name}-${theme}-${resolution}.png`),
          animations: "disabled",
        });
      };
      await expect(
        page.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
      await capture("login");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(
        page.getByRole("heading", { name: "Dashboard" }),
      ).toBeVisible();
      await capture("dashboard-normal");

      await page.goto("/account/password");
      await expect(
        page.getByRole("heading", { name: "Change password" }),
      ).toBeVisible();
      await capture("change-password-voluntary");
      await page.goto("/dashboard");
      await expect(
        page.getByRole("heading", { name: "Dashboard" }),
      ).toBeVisible();

      const dashboardState = page.getByRole("group", {
        name: "Preview dashboard state",
      });
      for (const state of ["Loading", "Empty", "Error"] as const) {
        await dashboardState.getByRole("button", { name: state }).click();
        await capture(`dashboard-${state.toLocaleLowerCase()}`);
      }
      await dashboardState.getByRole("button", { name: "Normal" }).click();

      await page.goto("/prototypes/invoices");
      await expect(
        page.locator(".invoice-list-page .invoice-toolbar"),
      ).toBeVisible();
      const stateControl = page.getByRole("group", {
        name: "Preview invoices list state",
      });
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-list-normal-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });
      for (const state of ["Loading", "Empty", "Error"] as const) {
        await stateControl.getByRole("button", { name: state }).click();
        await page.screenshot({
          path: join(
            screenshotDirectory,
            `invoice-list-${state.toLocaleLowerCase()}-${theme}-${resolution}.png`,
          ),
          animations: "disabled",
        });
      }

      await page.goto("/prototypes/invoices/new");
      await expect(page.locator(".invoice-builder-page")).toBeVisible();
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-builder-empty-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });

      await fillSampleInvoice(page, "sample-customer-01");
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-builder-filled-intra-state-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });

      await page
        .getByRole("combobox", { name: "Customer" })
        .selectOption("sample-customer-02");
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-builder-filled-inter-state-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });

      await page.goto("/prototypes/invoices/new");
      await expect(page.locator(".invoice-builder-page")).toBeVisible();
      await page.getByRole("button", { name: "Issue", exact: true }).click();
      await expect(page.locator(".invoice-error-summary")).toBeVisible();
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-builder-validation-errors-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });

      await page.goto("/prototypes/invoices/new");
      await expect(page.locator(".invoice-builder-page")).toBeVisible();
      await fillSampleInvoice(page, "sample-customer-01");
      await page.getByRole("button", { name: "Issue", exact: true }).click();
      await expect(
        page.getByRole("dialog", { name: "Issue this invoice?" }),
      ).toBeVisible();
      await page.screenshot({
        path: join(
          screenshotDirectory,
          `invoice-builder-issue-confirm-${theme}-${resolution}.png`,
        ),
        animations: "disabled",
      });
      await page.getByRole("button", { name: "Confirm issue" }).click();

      await page.goto("/prototypes/executive");
      await expect(
        page.getByRole("heading", { name: "Executive view" }),
      ).toBeVisible();
      const executiveState = page.getByRole("group", {
        name: "Preview executive state",
      });
      await capture("executive-normal");
      for (const state of ["Loading", "Empty", "Error"] as const) {
        await executiveState.getByRole("button", { name: state }).click();
        await capture(`executive-${state.toLocaleLowerCase()}`);
      }

      await page.goto("/prototypes/system-states");
      await expect(
        page.getByRole("heading", { name: "System states" }),
      ).toBeVisible();
      const systemScreens = [
        ["session-ended", "system-401"],
        ["forbidden", "system-403"],
        ["not-found", "system-404"],
        ["permissions-unavailable", "system-permissions-unavailable"],
        ["rate-limited", "system-429"],
        ["api-unreachable", "system-api-unreachable"],
        ["idle-warning", "system-idle-dialog"],
      ] as const;
      for (const [value, name] of systemScreens) {
        await page.getByLabel("System screen preview").selectOption(value);
        await capture(name);
      }

      await page.goto("/_design");
      await expect(
        page.getByRole("heading", { name: "Design system" }),
      ).toBeVisible();
      await capture("design-system");

      await page.goto("/prototypes/receipts");
      await expect(page.locator(".receipt-page")).toBeVisible();
      const receiptStateControl = page.getByRole("group", {
        name: "Preview receipts state",
      });
      const customer = page.getByLabel("Customer");
      const amount = page.getByLabel("Amount (Rs)");
      const saveScreenshot = async (state: string) => {
        await page.screenshot({
          path: join(
            screenshotDirectory,
            `receipt-${state}-${theme}-${resolution}.png`,
          ),
          animations: "disabled",
        });
      };

      await saveScreenshot("normal-empty-form");
      await amount.fill("103599.99");
      await page.getByRole("button", { name: "Allocate oldest first" }).click();
      await expect(page.getByRole("status")).toContainText("Fully allocated.");
      await saveScreenshot("filled-oldest-first-exact");

      await amount.fill("150000.00");
      await page.getByRole("button", { name: "Allocate oldest first" }).click();
      await expect(page.getByRole("status")).toContainText("Advance.");
      await saveScreenshot("advance");

      await amount.fill("100000.00");
      await expect(page.getByRole("alert")).toContainText(
        "Allocated amount exceeds the receipt",
      );
      await saveScreenshot("over-allocation");

      await customer.selectOption("sample-customer-02");
      await page.getByRole("button", { name: "Change customer" }).click();
      await expect(
        page.getByRole("heading", { name: "No outstanding invoices" }),
      ).toBeVisible();
      await saveScreenshot("empty-customer");

      await receiptStateControl
        .getByRole("button", { name: "Loading" })
        .click();
      await saveScreenshot("loading");
      await receiptStateControl.getByRole("button", { name: "Error" }).click();
      await saveScreenshot("error");
      await page.getByRole("button", { name: "Retry" }).click();

      await customer.selectOption("sample-customer-01");
      await amount.fill("200000.00");
      await page.getByRole("button", { name: "Save receipt" }).click();
      await expect(
        page.getByRole("dialog", { name: "Save this receipt?" }),
      ).toBeVisible();
      await saveScreenshot("save-confirm");

      await page.evaluate(() => sessionStorage.clear());
      await page.route("**/api/v1/auth/login", async (route) => {
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({
            message: "This account is temporarily locked.",
          }),
        });
      });
      await page.goto("/login");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(
        page.getByText("This account is temporarily locked."),
      ).toBeVisible();
      await capture("login-lockout");

      await page.evaluate(() => sessionStorage.clear());
      await page.unroute("**/api/v1/auth/login");
      await page.route("**/api/v1/auth/login", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "authenticated",
            access_token: "forced-password-token",
            expires_at: null,
            last_login_at: null,
            last_login_ip: null,
            user: {
              id: 1,
              name: "Example User",
              email: "finance.user@company.local",
              must_change_password: true,
            },
            companies: [],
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
              must_change_password: true,
            },
            companies: [],
          }),
        });
      });
      await page.goto("/login");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(
        page.getByRole("heading", { name: "Change password" }),
      ).toBeVisible();
      await capture("change-password-forced");
      await context.close();
    }
  }
});
