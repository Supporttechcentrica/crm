import { expect, test, type Locator, type Page } from "@playwright/test";

async function mockAuthentication(page: Page) {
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
    page.getByRole("heading", { name: expectedHeading }),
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
  await expect(page).toHaveTitle("Invoices | Finance CRM");
  await expect(page.locator("main h1")).toBeFocused();
});

test("completes the executive period and KPI flow with the keyboard", async ({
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

  const executiveLink = page.getByRole("link", { name: "Executive view" });
  await tabTo(page, executiveLink);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Executive view" }),
  ).toBeVisible();

  const quarter = page.getByRole("button", { name: "This quarter" });
  await tabTo(page, quarter);
  await page.keyboard.press("Enter");
  await expect(quarter).toHaveAttribute("aria-pressed", "true");

  const billedSales = page.locator(".executive-kpi").first();
  await tabTo(page, billedSales);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
});

test("covers the executive and system-state review flows", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("link", { name: "Executive view" }).click();
  await expect(
    page.getByRole("heading", { name: "Executive view" }),
  ).toBeVisible();
  await expect(page.locator("main h1")).toBeFocused();
  const billedSales = page.getByRole("link", { name: /^Billed sales / });
  const monthlyValue = await billedSales.getAttribute("aria-label");
  await page.getByRole("button", { name: "This quarter" }).click();
  await expect(billedSales).not.toHaveAttribute(
    "aria-label",
    monthlyValue ?? "",
  );
  await billedSales.click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await page.getByRole("link", { name: "System states" }).click();
  await expect(
    page.getByRole("heading", { name: "System states" }),
  ).toBeVisible();
  await page.getByLabel("System screen preview").selectOption("idle-warning");
  await expect(
    page.getByRole("dialog", { name: "Your session will end soon" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stay signed in" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("keeps timestamps formatted and trading status chips within the allowed vocabulary", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);

  const routes = [
    ["/dashboard", "Dashboard"],
    ["/prototypes/invoices", "Invoices"],
    ["/prototypes/invoices/new", "New invoice"],
    ["/prototypes/receipts", "Receipts"],
    ["/prototypes/executive", "Executive view"],
    ["/prototypes/system-states", "System states"],
    ["/_design", "Design system"],
    ["/members", "Company members"],
    ["/audit", "Audit trail"],
  ] as const;
  for (const [route, title] of routes) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: title, level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveTitle(`${title} | Finance CRM`);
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
    "/prototypes/invoices",
    "/prototypes/invoices/new",
    "/prototypes/receipts",
    "/prototypes/executive",
    "/prototypes/system-states",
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
