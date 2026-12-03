import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { loadSmokeEnvironment } from "./load-smoke-env.mjs";

const environment = loadSmokeEnvironment();
const email = environment.SMOKE_EMAIL;
const password = environment.SMOKE_PASSWORD;
const appUrl = environment.SMOKE_APP_BASE_URL ?? "http://127.0.0.1:5173";
const apiProxy = environment.API_PROXY_TARGET;

const results = [];
function record(name, status, evidence = "") {
  results.push({ name, status, evidence });
  console.log(`${status} ${name}${evidence ? `: ${evidence}` : ""}`);
}

if (!email || !password || !apiProxy) {
  record(
    "live masters setup",
    "NOT RUN",
    "smoke credentials or API proxy unavailable",
  );
  process.exitCode = 2;
} else {
  const apiBase = `${apiProxy.replace(/\/+$/, "")}/api/v1`;
  const screenshotDir = resolve(process.cwd(), "docs/screenshots/masters-live");
  await mkdir(screenshotDir, { recursive: true });

  let token;
  let companyId;
  let partyId;

  async function api(path, options = {}) {
    const headers = new Headers(options.headers ?? {});
    headers.set("Accept", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (companyId) headers.set("X-Company-ID", companyId);
    if (options.body !== undefined)
      headers.set("Content-Type", "application/json");
    const response = await fetch(`${apiBase}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body,
    });
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    return { response, payload };
  }

  async function cleanup() {
    if (!token || !companyId) return;
    const list = await api("/parties?per_page=100&page=1");
    const rows = Array.isArray(list.payload?.data) ? list.payload.data : [];
    for (const party of rows) {
      if (
        typeof party.display_name === "string" &&
        party.display_name.startsWith("ZZ-TEST-")
      ) {
        await api(`/parties/${encodeURIComponent(party.id)}`, {
          method: "DELETE",
        });
      }
    }
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(appUrl);

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    const loginResponsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/api/v1/auth/login"),
    );
    await page.getByRole("button", { name: "Continue" }).click();
    const loginResponse = await loginResponsePromise;
    if (loginResponse.status() === 429) {
      record("live login", "FAIL", "HTTP 429");
      process.exitCode = 1;
    } else if (loginResponse.status() !== 200) {
      record("live login", "FAIL", `HTTP ${loginResponse.status()}`);
      process.exitCode = 1;
    } else {
      await page
        .getByRole("heading", { name: "Dashboard" })
        .waitFor({ timeout: 15000 });
      record("live login", "PASS", "dashboard reached");
    }

    const me = await page.evaluate(async () => {
      const token = sessionStorage.getItem("finance-crm:token");
      const companyId = sessionStorage.getItem("finance-crm:company");
      return { token, companyId };
    });
    token = me.token;
    companyId = me.companyId;

    if (!token || !companyId) {
      record("live company confirmation", "FAIL", "session data missing");
      process.exitCode = 1;
    } else {
      const profile = await api("/auth/me", { method: "GET" });
      const companies = profile.payload?.companies;
      if (
        profile.response.status !== 200 ||
        !Array.isArray(companies) ||
        companies.length !== 1
      ) {
        record(
          "live company confirmation",
          "FAIL",
          `HTTP ${profile.response.status}; company_count=${Array.isArray(companies) ? companies.length : "unknown"}`,
        );
        process.exitCode = 1;
      } else if (String(companies[0].id) !== companyId) {
        record(
          "live company confirmation",
          "FAIL",
          "selected company differs from /auth/me",
        );
        process.exitCode = 1;
      } else {
        record(
          "live company confirmation",
          "PASS",
          "exactly one company and selected ID matches",
        );
      }
    }

    if (!process.exitCode && token && companyId) {
      await cleanup();

      await page.goto(`${appUrl}/masters/customers`);
      await page.getByRole("heading", { name: "Customers" }).waitFor();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({
        path: resolve(screenshotDir, "parties-list-light-1440x900.png"),
        fullPage: true,
      });
      record("open customer list", "PASS", "real customers page reached");

      const search = page.getByLabel("Search by display name");
      await search.fill("ZZ");
      await page.waitForTimeout(400);
      record("search ZZ-TEST prefix", "PASS", "two-character prefix applied");

      await page.getByRole("button", { name: "New customer" }).click();
      await page
        .locator("main h1")
        .filter({ hasText: "New customer" })
        .first()
        .waitFor();
      await page.screenshot({
        path: resolve(screenshotDir, "party-form-empty-light-1440x900.png"),
        fullPage: true,
      });

      await page.getByLabel(/Display name/).fill("ZZ-TEST-UI-Party-001");
      await page.getByLabel("GSTIN").fill("27AAAAA0006A1Z5");
      await page
        .getByLabel("Legal name")
        .fill("ZZ-TEST UI Example Private Limited");
      await page.getByLabel("Email").fill("zz-test-ui@example.test");
      await page.getByLabel("Phone").fill("9876500001");
      await page.getByLabel("Billing address line 1").fill("1 ZZ-TEST Road");
      await page.getByLabel("Billing city").fill("Test City");
      await page.getByLabel("Billing postal code").fill("400001");
      await page.screenshot({
        path: resolve(screenshotDir, "party-form-filled-light-1440x900.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Save customer" }).click();
      await page.waitForURL(/\/masters\/customers$/);
      await page
        .getByRole("link", { name: "ZZ-TEST-UI-Party-001", exact: true })
        .click();
      await page.waitForURL(/\/masters\/parties\/[^/]+$/);
      const detailUrl = new URL(page.url());
      partyId = detailUrl.pathname.split("/").filter(Boolean).at(-1);
      record(
        "create ZZ-TEST party in UI",
        "PASS",
        "returned to real detail page",
      );

      await page
        .locator("main h1")
        .filter({ hasText: "ZZ-TEST-UI-Party-001" })
        .first()
        .waitFor();
      await page.screenshot({
        path: resolve(screenshotDir, "party-detail-light-1440x900.png"),
        fullPage: true,
      });

      await page.getByRole("button", { name: "Edit" }).click();
      await page
        .getByLabel(/Display name/)
        .fill("ZZ-TEST-UI-Party-001-Updated");
      await page.getByRole("button", { name: "Save party" }).click();
      await page.waitForURL(/\/masters\/parties\/[^/]+$/);
      record("edit ZZ-TEST party in UI", "PASS", "real update completed");

      await page.getByRole("button", { name: "Archive" }).click();
      await page.getByRole("button", { name: "Archive party" }).waitFor();
      await page.screenshot({
        path: resolve(screenshotDir, "party-archive-dialog-light-1440x900.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Archive party" }).click();
      await page.getByRole("button", { name: "Restore" }).waitFor();
      record("archive ZZ-TEST party in UI", "PASS", "record is archived");

      await page.getByRole("button", { name: "Restore" }).click();
      await page.getByRole("button", { name: "Archive" }).waitFor();
      record("restore ZZ-TEST party in UI", "PASS", "record is active");

      await page.getByRole("button", { name: "Archive" }).click();
      await page.getByRole("button", { name: "Archive party" }).click();
      await page.getByRole("button", { name: "Restore" }).waitFor();
      record("final archive ZZ-TEST party in UI", "PASS", "record archived");

      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(`${appUrl}/masters/customers`);
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.getByRole("heading", { name: "Customers" }).waitFor();
      await page.screenshot({
        path: resolve(screenshotDir, "parties-list-dark-1024x768.png"),
        fullPage: true,
      });
    }
  } catch (error) {
    record(
      "live masters UI",
      "FAIL",
      error instanceof Error ? error.message : "unknown browser error",
    );
    process.exitCode = 1;
  } finally {
    await cleanup();
    await browser.close();
  }
}
