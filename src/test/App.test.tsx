import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
} from "../shared/api/httpClient";

const authMocks = vi.hoisted(() => ({
  login: vi.fn(),
  me: vi.fn(),
  logout: vi.fn(),
  changePassword: vi.fn(),
  permissionsUnavailable: false,
}));

function switchCompany(companyName: string) {
  fireEvent.click(screen.getByRole("button", { name: /Switch company/ }));
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(companyName, "i") }),
  );
}

vi.mock("../features/auth/authAdapter", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../features/auth/authAdapter")>();
  return {
    ...actual,
    createAuthAdapter: () => authMocks,
  };
});

vi.mock("../shared/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/permissions")>();
  return {
    ...actual,
    MockPermissionSource: class {
      async getEffectivePermissions(companyId: string): Promise<{
        status: "ready" | "unavailable";
        permissions: import("../shared/permissions").Permission[];
      }> {
        if (authMocks.permissionsUnavailable) {
          return { status: "unavailable" as const, permissions: [] };
        }
        return new actual.MockPermissionSource().getEffectivePermissions(
          companyId,
        );
      }
    },
  };
});

import App from "../App";

const authenticated = {
  token: "session-token",
  user: { id: "1", name: "Example User", email: "user@example.com" },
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
      permissions: ["members.view", "sales.view", "sales.manage"],
    },
  ],
};

function setPath(path: string) {
  window.history.replaceState({}, "", path);
}

describe("application flows", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    sessionStorage.clear();
    setPath("/");
    authMocks.login.mockReset();
    authMocks.me.mockReset();
    authMocks.logout.mockReset();
    authMocks.changePassword.mockReset();
    authMocks.changePassword.mockResolvedValue(undefined);
    authMocks.permissionsUnavailable = false;
    authMocks.logout.mockResolvedValue(undefined);
    authMocks.me.mockResolvedValue({
      user: authenticated.user,
      companies: authenticated.companies,
    });
  });

  it("reports login errors and toggles password visibility", async () => {
    authMocks.login.mockRejectedValue(new Error("invalid credentials"));
    render(<App />);
    expect(
      screen.getByRole("img", {
        name: "Centrica One — Smart Billing. Smarter Finance.",
      }),
    ).toBeVisible();
    expect(document.title).toBe("Sign in | Centrica One");
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(password).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("Email or password is incorrect."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("renders the supplied dark-mode logo asset for both login brand placements", () => {
    render(<App />);
    const darkLogos =
      document.querySelectorAll<HTMLImageElement>(".lg-logo-dark");
    expect(darkLogos).toHaveLength(2);
    for (const logo of darkLogos) {
      expect(logo).toHaveAttribute("src", "/centrica-one-logo-dark.png");
    }
    expect(
      screen.getByRole("img", {
        name: "Centrica One — Smart Billing. Smarter Finance.",
      }),
    ).toBeInTheDocument();
  });

  it("rejects an authenticated response without a token", async () => {
    authMocks.login.mockResolvedValue({
      companies: authenticated.companies,
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("Email or password is incorrect."),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
  });

  it("logs in, switches company, opens prototypes and signs out", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole(
        "heading",
        { name: "Dashboard" },
        { timeout: 5000 },
      ),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBe("session-token");

    switchCompany("Example Company Two");
    await waitFor(() =>
      expect(document.querySelector(".topbar-company-name")).toHaveTextContent(
        "Example Company Two",
      ),
    );

    fireEvent.click(screen.getByRole("link", { name: "Invoices" }));
    expect(
      await screen.findByRole("heading", { name: "Invoices" }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByText("Example User", { selector: ".topbar-user-name" }),
    );
    fireEvent.click(
      within(screen.getByRole("menu")).getByRole("button", {
        name: "Sign out",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
    expect(authMocks.logout).toHaveBeenCalledOnce();
  });

  it("/accounting still renders the normal 404", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });

    window.history.pushState({}, "", "/accounting");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByText(
        "This route is not available in the production application.",
      ),
    ).toBeVisible();
  });

  it.each([["/admin/team", "Team & access"]])(
    "wires %s through the permission-gated application shell",
    async (path, title) => {
      authMocks.login.mockResolvedValue(authenticated);
      vi.stubEnv("VITE_USE_MOCK_API", "true");
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByRole("heading", { name: "Dashboard" });
      switchCompany("Example Company Two");
      await waitFor(() =>
        expect(
          document.querySelector(".topbar-company-name"),
        ).toHaveTextContent("Example Company Two"),
      );
      window.history.pushState({}, "", path);
      fireEvent(window, new PopStateEvent("popstate"));
      expect(await screen.findByRole("heading", { name: title })).toBeVisible();
      expect(screen.getByRole("link", { name: "Team" })).toBeVisible();
    },
  );

  it("uses backend membership permissions in local connected mode", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    const user = {
      id: "1",
      name: "Admin",
      email: "admin@gmail.com",
    };
    const company = {
      id: "2",
      legal_name: "Admin Company",
      trade_name: "Admin Company",
      gstin: null,
      role: "owner",
      permissions: ["members.view"],
    };
    authMocks.login.mockResolvedValue({
      token: "session-token",
      user,
      companies: [company],
    });
    authMocks.me.mockResolvedValue({ user, companies: [company] });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("link", { name: "Team" })).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Roles" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector(".topbar-company-name")).toHaveTextContent(
      "Admin Company",
    );
    await screen.findByRole("heading", { name: "Dashboard" });

    window.history.pushState({}, "", "/admin/roles");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByText(
        "This route is not available in the production application.",
      ),
    ).toBeVisible();
  });

  it("removes the System states prototype route", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });

    expect(
      screen.queryByRole("link", { name: "System states" }),
    ).not.toBeInTheDocument();
    window.history.pushState({}, "", "/prototypes/system-states");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", {
        name: "Page not found",
        level: 2,
      }),
    ).toBeVisible();
    expect(
      await screen.findByText(
        "This route is not available in the production application.",
      ),
    ).toBeVisible();
  });

  it("removes Items navigation and routes", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });

    expect(
      screen.queryByRole("link", { name: /^Items$/ }),
    ).not.toBeInTheDocument();
    window.history.pushState({}, "", "/masters/items");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", {
        name: "Page not found",
        level: 2,
      }),
    ).toBeVisible();
  });

  it.each([
    ["Tax rates", "Tax rates"],
    ["Import and export", "Import and export"],
  ])(
    "wires the %s route through the application shell",
    async (label, title) => {
      authMocks.login.mockResolvedValue(authenticated);
      vi.stubEnv("VITE_USE_MOCK_API", "true");
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByRole("heading", { name: "Dashboard" });
      fireEvent.click(screen.getByRole("link", { name: label }));
      expect(
        await screen.findAllByRole("heading", { name: title, level: 1 }),
      ).toHaveLength(1);
      if (title === "Tax rates") {
        await screen.findByText("GST 18%");
        expect(
          screen.getAllByRole("heading", { name: title, level: 1 }),
        ).toHaveLength(1);
      }
    },
  );

  it.each([
    ["/admin/team", "Team & access", ".masters-page"],
    ["/admin/financial-years", "Financial years", ".financial-years-page"],
    ["/admin/company-settings", "Company settings", ".company-settings-page"],
    ["/masters/data-exchange", "Import and export", ".data-exchange-page"],
    ["/accounting/journals", "Journal vouchers", ".journal-vouchers"],
    ["/money/receipts", "Record Payment", ".receipt-page"],
  ])(
    "shows one non-empty page heading on %s",
    async (path, title, pageSelector) => {
      authMocks.login.mockResolvedValue(authenticated);
      vi.stubEnv("VITE_USE_MOCK_API", "true");
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await screen.findByRole("heading", { name: "Dashboard" });
      if (path === "/admin/team") {
        switchCompany("Example Company Two");
        await waitFor(() =>
          expect(
            document.querySelector(".topbar-company-name"),
          ).toHaveTextContent("Example Company Two"),
        );
      }

      window.history.pushState({}, "", path);
      fireEvent(window, new PopStateEvent("popstate"));
      await waitFor(() =>
        expect(document.querySelector(pageSelector)).not.toBeNull(),
      );

      const pageHeadings = Array.from(
        document.querySelectorAll("#main-content h1"),
      )
        .map((heading) => heading.textContent?.trim() ?? "")
        .filter(Boolean);
      expect(pageHeadings).toEqual([title]);
    },
  );

  it.each([
    ["/admin/team", "Team & access"],
    ["/admin/financial-years", "Financial years"],
    ["/admin/company-settings", "Company settings"],
  ])("focuses the %s page heading after navigation", async (path, title) => {
    authMocks.login.mockResolvedValue(authenticated);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    if (path === "/admin/team") {
      switchCompany("Example Company Two");
      await waitFor(() =>
        expect(
          document.querySelector(".topbar-company-name"),
        ).toHaveTextContent("Example Company Two"),
      );
      (document.activeElement as HTMLElement | null)?.blur();
    }

    window.history.pushState({}, "", path);
    fireEvent(window, new PopStateEvent("popstate"));
    const heading = await screen.findByRole("heading", {
      name: title,
      level: 1,
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("shows last_login_at returned by the profile endpoint", async () => {
    const lastLoginAt = "2026-11-17T10:00:00Z";
    const expiresAt = "2099-11-18T10:00:00Z";
    authMocks.login.mockResolvedValue({ ...authenticated, expiresAt });
    authMocks.me.mockResolvedValue({
      user: { ...authenticated.user, last_login_at: lastLoginAt },
      companies: authenticated.companies,
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(
      screen.getByText("Example User", { selector: ".topbar-user-name" }),
    );
    expect(await screen.findByText(/Last login:/)).toBeVisible();
    expect(await screen.findByText("17 Nov 2026, 3:30 pm IST")).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:expires-at")).toBe(expiresAt);
  });

  it("ends the session when the profile endpoint returns unauthorized", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    authMocks.me.mockRejectedValue(
      new ApiError({ status: 401, message: "Unauthorized", kind: "http" }),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
      expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
    });
    expect(
      screen.queryByRole("heading", { name: "Dashboard" }),
    ).not.toBeInTheDocument();
  });

  it("shows a profile error and fails closed when profile and permissions are unavailable", async () => {
    authMocks.permissionsUnavailable = true;
    authMocks.login.mockResolvedValue(authenticated);
    authMocks.me.mockRejectedValue(
      new ApiError({ status: 403, message: "Forbidden", kind: "http" }),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByText(
        "Unable to refresh your account details from the server.",
      ),
    ).toBeVisible();
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();

    window.history.pushState({}, "", "/members");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByText(
        "Permissions are not available from the server yet. Please contact your organization owner.",
      ),
    ).toBeVisible();
  });

  it("bootstraps an existing token and uses account defaults for an empty profile", async () => {
    sessionStorage.setItem("finance-crm:token", "existing-token");
    sessionStorage.setItem("finance-crm:company", "C-EXISTING");
    authMocks.me.mockResolvedValue({
      user: { id: "2", email: "existing@example.test" },
      companies: [],
    });

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(
      screen.getByText("Account", { selector: ".topbar-user-name" }),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBe("existing-token");
    expect(authMocks.me).toHaveBeenCalledOnce();
  });

  it("uses the legal company name when the profile omits a trade name", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    authMocks.me.mockResolvedValue({
      user: authenticated.user,
      companies: [{ id: "C-LEGAL", legal_name: "Legal Name Only" }],
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByText("Legal Name Only", {
        selector: ".topbar-company-name",
      }),
    ).toBeInTheDocument();
  });

  it("clears the local session when backend logout fails", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    authMocks.logout.mockRejectedValue(new Error("network unavailable"));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(
      screen.getByText("Example User", { selector: ".topbar-user-name" }),
    );
    fireEvent.click(
      within(screen.getByRole("menu")).getByRole("button", {
        name: "Sign out",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
    expect(
      screen.getByText(
        "Signed out locally; the server logout could not be confirmed.",
      ),
    ).toBeVisible();
  });

  it("renders a denied direct route when company permissions do not grant it", async () => {
    const company = {
      ...authenticated.companies[0],
      permissions: ["party.view"],
    };
    authMocks.login.mockResolvedValue({
      ...authenticated,
      companies: [company],
    });
    authMocks.me.mockResolvedValue({
      user: authenticated.user,
      companies: [company],
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    window.history.pushState({}, "", "/members");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByText("You do not have access to this feature."),
    ).toBeVisible();
  });

  it("supports authenticated login and route fallback", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();

    window.history.pushState({}, "", "/not-a-route");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      (await screen.findAllByRole("heading", { name: "Page not found" }))
        .length,
    ).toBeGreaterThan(0);
  });

  it.each([
    [
      "/sales/documents/new?type=sales_invoice#builder",
      "/invoices/new?type=sales_invoice#builder",
    ],
    [
      "/prototypes/invoices/new?type=sales_invoice#builder",
      "/invoices/new?type=sales_invoice#builder",
    ],
    [
      "/prototypes/invoices?status=draft#builder",
      "/invoices?status=draft#builder",
    ],
    ["/prototypes/executive", "/insights"],
  ])("redirects legacy route %s to %s", async (legacyPath, invoicePath) => {
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });

    window.history.pushState({}, "", legacyPath);
    fireEvent(window, new PopStateEvent("popstate"));

    await waitFor(() => {
      expect(
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
      ).toBe(invoicePath);
    });
  });

  it.each([
    "/",
    "/dashboard",
    "/invoices",
    "/invoices/new",
    "/money/receipts",
    "/prototypes/executive",
    "/_design",
    "/members",
    "/audit",
    "/account/password",
    "/not-a-route",
  ])("restricts %s until a forced password change succeeds", async (route) => {
    authMocks.login.mockResolvedValue({
      ...authenticated,
      user: { ...authenticated.user, must_change_password: true },
    });
    setPath(`/login?returnTo=${encodeURIComponent(route)}`);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { name: "Change password" }),
    ).toBeVisible();
    expect(window.location.pathname).toBe("/change-password");
  });

  it("falls back to the dashboard after a hostile returnTo and forced password change", async () => {
    authMocks.login.mockResolvedValue({
      ...authenticated,
      user: { ...authenticated.user, must_change_password: true },
    });
    setPath("/login?returnTo=%2F%2Fevil.test");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Change password" });
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(window.location.pathname).toBe("/dashboard");
    expect(authMocks.changePassword).toHaveBeenCalledWith(
      "Old!Pass1",
      "Strong!Pass1",
      "Strong!Pass1",
    );
  });

  it("redirects to password change when an API requires it", async () => {
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });

    window.dispatchEvent(new Event(AUTH_PASSWORD_CHANGE_REQUIRED_EVENT));
    expect(
      await screen.findByRole("heading", { name: "Change password" }),
    ).toBeVisible();
    expect(
      screen.getByText("You must change your password before continuing."),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
  });

  it("signs out from the restricted password-change screen", async () => {
    authMocks.login.mockResolvedValue({
      ...authenticated,
      user: { ...authenticated.user, must_change_password: true },
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Change password" });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(authMocks.logout).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
  });

  it("ends the session when password change returns 401", async () => {
    authMocks.login.mockResolvedValue({
      ...authenticated,
      user: { ...authenticated.user, must_change_password: true },
    });
    authMocks.changePassword.mockRejectedValue(
      new ApiError({ status: 401, message: "Unauthorized", kind: "http" }),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Change password" });
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
    expect(authMocks.logout).toHaveBeenCalledOnce();
  });

  it("starts a throttled keep-alive while authenticated and stops after sign-out", async () => {
    const now = Date.now();
    const dateNow = vi.spyOn(Date, "now").mockReturnValue(now);
    authMocks.login.mockResolvedValue(authenticated);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    expect(authMocks.me).toHaveBeenCalledOnce();

    dateNow.mockReturnValue(now + 5 * 60 * 1000);
    fireEvent(window, new Event("pointerdown"));
    expect(authMocks.me).toHaveBeenCalledTimes(2);
    fireEvent(window, new Event("keydown"));
    expect(authMocks.me).toHaveBeenCalledTimes(2);

    fireEvent.click(
      screen.getByText("Example User", { selector: ".topbar-user-name" }),
    );
    fireEvent.click(
      within(screen.getByRole("menu")).getByRole("button", {
        name: "Sign out",
      }),
    );
    await screen.findByRole("heading", { name: "Sign in" });
    dateNow.mockReturnValue(now + 10 * 60 * 1000);
    fireEvent(window, new Event("pointerdown"));
    expect(authMocks.me).toHaveBeenCalledTimes(2);
  });
});
