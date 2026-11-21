import { chromium } from "playwright";
import { loadSmokeEnvironment } from "./load-smoke-env.mjs";

const environment = loadSmokeEnvironment();
const email = environment.SMOKE_EMAIL;
const password = environment.SMOKE_PASSWORD;
const appUrl = new URL(
  environment.SMOKE_APP_BASE_URL ?? "http://127.0.0.1:5173",
);

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function isApiResponse(response, endpoint, method) {
  const url = new URL(response.url());
  return (
    url.pathname.endsWith(`/api/v1/${endpoint}`) &&
    response.request().method() === method
  );
}

async function waitForStatus(responsePromise, endpoint) {
  const response = await responsePromise;
  assert(
    response.status() >= 200 && response.status() < 300,
    `${endpoint} returned HTTP ${response.status()}.`,
  );
  return response;
}

async function main() {
  assert(
    email && password,
    "Set SMOKE_EMAIL and SMOKE_PASSWORD in the terminal environment.",
  );
  assert(
    appUrl.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(appUrl.hostname),
    "SMOKE_APP_BASE_URL must use localhost or 127.0.0.1.",
  );

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(appUrl.href);

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    let loginResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, "auth/login", "POST"),
    );
    const profileResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, "auth/me", "GET"),
    );
    void profileResponsePromise.catch(() => undefined);
    await page.getByRole("button", { name: "Continue" }).click();
    let loginResponse = await loginResponsePromise;
    if (loginResponse.status() === 429) {
      await page.waitForTimeout(60_000);
      loginResponsePromise = page.waitForResponse((response) =>
        isApiResponse(response, "auth/login", "POST"),
      );
      await page.getByRole("button", { name: "Continue" }).click();
      loginResponse = await loginResponsePromise;
    }
    if (loginResponse.status() < 200 || loginResponse.status() >= 300) {
      console.log(`FAIL login: HTTP ${loginResponse.status()}`);
      process.exitCode = 1;
      return;
    }
    console.log(`PASS login: HTTP ${loginResponse.status()}`);

    const profileResponse = await waitForStatus(
      profileResponsePromise,
      "/auth/me",
    );
    const profile = await profileResponse.json();
    console.log(`PASS /auth/me: HTTP ${profileResponse.status()}`);
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    const storageState = await page.evaluate(() => ({
      token: sessionStorage.getItem("finance-crm:token"),
      localStorageLength: localStorage.length,
    }));
    assert(
      storageState.token,
      "Authenticated token was not found in sessionStorage.",
    );
    assert(storageState.localStorageLength === 0, "localStorage is not empty.");
    console.log("PASS token is in sessionStorage only; localStorage is empty");

    const lastLoginAt = profile?.user?.last_login_at;
    if (typeof lastLoginAt === "string" && lastLoginAt.length > 0) {
      await page.locator(".user-menu summary").click();
      const displayedLastLogin = page.locator(".user-menu .last-login time");
      await displayedLastLogin.waitFor();
      const formattedLastLogin = await displayedLastLogin.textContent();
      assert(
        formattedLastLogin?.trim() && formattedLastLogin.trim() !== lastLoginAt,
        "last_login_at was not displayed in the formatted shell presentation.",
      );
      console.log("PASS last-login value from /auth/me is displayed formatted");
    } else {
      assert(
        (lastLoginAt === null || lastLoginAt === undefined) &&
          (await page.getByText(/^Last login:/).count()) === 0,
        "/auth/me last_login_at was malformed or rendered unexpectedly.",
      );
      console.log(
        "PASS last_login_at is absent; no last-login display is rendered",
      );
    }

    const reloadProfilePromise = page.waitForResponse((response) =>
      isApiResponse(response, "auth/me", "GET"),
    );
    await page.reload();
    const reloadProfile = await waitForStatus(reloadProfilePromise, "/auth/me");
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    assert(
      (await page.evaluate(() =>
        sessionStorage.getItem("finance-crm:token"),
      )) === storageState.token,
      "Session token changed or disappeared after reload.",
    );
    assert(
      (await page.evaluate(() => localStorage.length)) === 0,
      "localStorage is not empty after reload.",
    );
    console.log(
      `PASS reload remains signed in: /auth/me HTTP ${reloadProfile.status()}`,
    );

    const logoutResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, "auth/logout", "POST"),
    );
    await page.locator(".user-menu summary").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    const logoutResponse = await waitForStatus(
      logoutResponsePromise,
      "/auth/logout",
    );
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    assert(
      (await page.evaluate(() =>
        sessionStorage.getItem("finance-crm:token"),
      )) === null,
      "Logout did not clear the session token.",
    );
    console.log(`PASS logout: HTTP ${logoutResponse.status()}`);

    await page.evaluate(() =>
      sessionStorage.setItem("finance-crm:token", "invalid-smoke-token"),
    );
    const invalidProfilePromise = page.waitForResponse((response) =>
      isApiResponse(response, "auth/me", "GET"),
    );
    await page.reload();
    const invalidProfile = await invalidProfilePromise;
    assert(
      invalidProfile.status() === 401,
      `/auth/me returned HTTP ${invalidProfile.status()} for a garbage token.`,
    );
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    assert(
      (await page.getByRole("heading", { name: "Dashboard" }).count()) === 0,
      "Authenticated workspace was rendered for a garbage token.",
    );
    console.log("PASS garbage token is rejected and ends on /login: HTTP 401");

    await context.close();
  } finally {
    await browser.close();
  }
}

await main();
