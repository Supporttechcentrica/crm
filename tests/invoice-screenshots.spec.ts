import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
] as const;
const screenshotDirectory = join(process.cwd(), "docs", "screenshots");

async function mockAuthentication(page: Page) {
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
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

test("capture invoice states at the required viewports and themes @invoice-screenshots", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  test.skip(
    process.env.CAPTURE_INVOICE_SCREENSHOTS !== "1",
    "Set CAPTURE_INVOICE_SCREENSHOTS=1 to regenerate documented screenshots.",
  );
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
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(
        page.getByRole("heading", { name: "Dashboard" }),
      ).toBeVisible();
      const resolution = `${viewport.width}x${viewport.height}`;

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
      await context.close();
    }
  }
});
