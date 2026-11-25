import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";

const appMocks = vi.hoisted(() => ({
  login: vi.fn(),
  me: vi.fn(),
  logout: vi.fn(),
  permissionMode: "ready" as "ready" | "unavailable" | "reject" | "defer",
}));

type PermissionResult = {
  status: "ready" | "unavailable";
  permissions: import("../shared/permissions").Permission[];
};

type ProfileResult = import("../shared/api/authSchemas.mjs").AuthMeResponse;

let resolvePermission: ((result: PermissionResult) => void) | undefined;
let rejectPermission: ((error: unknown) => void) | undefined;
let resolveProfile: ((result: ProfileResult) => void) | undefined;

vi.mock("../features/auth/authAdapter", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../features/auth/authAdapter")>();
  return {
    ...actual,
    createAuthAdapter: () => appMocks,
  };
});

vi.mock("../shared/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/permissions")>();
  return {
    ...actual,
    MockPermissionSource: class {
      async getEffectivePermissions(
        companyId: string,
        companies: import("../shared/api/authSchemas.mjs").CompanyMembership[] = [],
      ) {
        if (appMocks.permissionMode === "reject") {
          throw new Error("Permission source failed.");
        }
        if (appMocks.permissionMode === "defer") {
          return new Promise<PermissionResult>((resolve, reject) => {
            resolvePermission = resolve;
            rejectPermission = reject;
          });
        }
        if (appMocks.permissionMode === "unavailable") {
          return { status: "unavailable" as const, permissions: [] };
        }
        return new actual.MockPermissionSource().getEffectivePermissions(
          companyId,
          companies,
        );
      }
    },
  };
});

import App from "../App";

const authenticated = {
  token: "slice-f-session-token",
  user: {
    id: "sample-user",
    name: "Sample Operator",
    email: "operator@example.test",
  },
  companies: [
    {
      id: "C-101",
      legal_name: "Sample Company Pvt Ltd",
      trade_name: "Sample Company",
      gstin: "27SAMPLE0000A1Z5",
    },
  ],
};

function setPath(path: string) {
  window.history.replaceState({}, "", path);
}

async function signIn() {
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Dashboard" });
}

describe("application system flows", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    setPath("/login");
    appMocks.login.mockReset();
    appMocks.me.mockReset();
    appMocks.logout.mockReset();
    appMocks.permissionMode = "ready";
    resolvePermission = undefined;
    resolveProfile = undefined;
    appMocks.login.mockResolvedValue(authenticated);
    appMocks.me.mockResolvedValue({
      user: authenticated.user,
      companies: authenticated.companies,
    });
    appMocks.logout.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("recovers from a transient login network failure through explicit retry", async () => {
    appMocks.login
      .mockRejectedValueOnce(
        new ApiError({ status: 0, kind: "network", isRetryable: true }),
      )
      .mockResolvedValueOnce(authenticated);
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: authenticated.user.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "sample-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Connection unavailable")).toBeVisible();
    expect(appMocks.login).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(appMocks.login).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      "rate-limited",
      new ApiError({ status: 429, retryAfterSeconds: 1 }),
      "Request limit reached",
    ],
    [
      "timed out",
      new ApiError({ status: 0, kind: "timeout" }),
      "Connection unavailable",
    ],
    [
      "server failure",
      new ApiError({ status: 503, kind: "http" }),
      "Account details unavailable",
    ],
  ])(
    "presents a recoverable login message when the service is %s",
    async (_caseName, error, message) => {
      appMocks.login.mockRejectedValueOnce(error);
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      expect(await screen.findByText(message)).toBeVisible();
      expect(appMocks.login).toHaveBeenCalledOnce();
    },
  );

  it("uses the default retry delay when the rate limit omits Retry-After", async () => {
    appMocks.login.mockRejectedValueOnce(
      new ApiError({ status: 429, message: "Too many attempts" }),
    );
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("timer")).toHaveTextContent(
      "Retry in 60 seconds",
    );
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it.each([
    [
      "includes a request ID",
      new ApiError({
        status: 401,
        message: "Invalid credentials",
        requestId: "req-login-1",
      }),
      "Invalid credentials Request ID: req-login-1",
    ],
    [
      "shows a client error without a request ID",
      new ApiError({ status: 403, message: "Access denied" }),
      "Access denied",
    ],
  ])(
    "shows login details when the service %s",
    async (_caseName, error, message) => {
      appMocks.login.mockRejectedValueOnce(error);
      render(<App />);

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(message);
    },
  );

  it.each([
    ["unauthorized", new ApiError({ status: 401, kind: "http" }), "Sign in"],
    ["unavailable", new ApiError({ status: 503, kind: "http" }), "Dashboard"],
  ])(
    "handles a %s keep-alive response",
    async (_caseName, error, expectedHeading) => {
      const dateNow = vi.spyOn(Date, "now").mockReturnValue(0);
      appMocks.me
        .mockResolvedValueOnce({
          user: authenticated.user,
          companies: authenticated.companies,
        })
        .mockRejectedValueOnce(error);
      render(<App />);
      await signIn();

      dateNow.mockReturnValue(5 * 60 * 1000);
      fireEvent(window, new Event("pointerdown"));

      expect(
        await screen.findByRole("heading", { name: expectedHeading }),
      ).toBeVisible();
    },
  );

  it.each([
    ["unauthorized", new ApiError({ status: 401, kind: "http" }), "Sign in"],
    ["unavailable", new ApiError({ status: 503, kind: "http" }), "Dashboard"],
  ])(
    "handles a %s response when staying signed in",
    async (_caseName, error, expectedHeading) => {
      vi.useFakeTimers();
      appMocks.me
        .mockResolvedValueOnce({
          user: authenticated.user,
          companies: authenticated.companies,
        })
        .mockRejectedValueOnce(error);
      render(<App />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Continue" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(25 * 60 * 1000);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(
        screen.getByRole("heading", { name: expectedHeading }),
      ).toBeVisible();
    },
  );

  it("keeps the workspace visible and retries a transient profile failure", async () => {
    appMocks.me
      .mockRejectedValueOnce(
        new ApiError({ status: 503, kind: "http", isRetryable: true }),
      )
      .mockResolvedValueOnce({
        user: authenticated.user,
        companies: authenticated.companies,
      });
    render(<App />);
    await signIn();

    expect(screen.getByText("Account details unavailable")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(appMocks.me).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(screen.queryByText("Account details unavailable")).toBeNull();
  });

  it("uses the dashboard default when a login has no companies", async () => {
    appMocks.login.mockResolvedValue({ ...authenticated, companies: [] });
    appMocks.me.mockResolvedValue({
      user: authenticated.user,
      companies: [],
    });
    render(<App />);

    await signIn();
    expect(sessionStorage.getItem("finance-crm:company")).toBe("");
  });

  it("fails closed when permissions are unavailable and retries the source", async () => {
    appMocks.permissionMode = "unavailable";
    render(<App />);
    await signIn();
    window.history.pushState({}, "", "/members");
    fireEvent(window, new PopStateEvent("popstate"));

    expect(
      await screen.findByText(
        "Controls remain hidden until permissions are available from the server.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Membership overview" }),
    ).toBeNull();

    appMocks.permissionMode = "ready";
    fireEvent.click(screen.getByRole("button", { name: "Retry permissions" }));
    expect(
      await screen.findByRole("heading", { name: "Membership overview" }),
    ).toBeVisible();
  });

  it("fails closed and offers retry if the permission source rejects", async () => {
    appMocks.permissionMode = "reject";
    render(<App />);
    await signIn();
    window.history.pushState({}, "", "/members");
    fireEvent(window, new PopStateEvent("popstate"));

    expect(
      await screen.findByRole("button", { name: "Retry permissions" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Membership overview" }),
    ).toBeNull();
  });

  it("ignores a pending profile response after the app unmounts", async () => {
    appMocks.me.mockReturnValue(
      new Promise<ProfileResult>((resolve) => {
        resolveProfile = resolve;
      }),
    );
    sessionStorage.setItem("finance-crm:token", "session-token");
    const { unmount } = render(<App />);
    await waitFor(() => expect(resolveProfile).toBeDefined());
    unmount();

    await act(async () => {
      resolveProfile?.({
        user: authenticated.user,
        companies: authenticated.companies,
      });
      await Promise.resolve();
    });
  });

  it("ignores a pending permission response after the app unmounts", async () => {
    appMocks.permissionMode = "defer";
    const { unmount } = render(<App />);
    await signIn();
    await waitFor(() => expect(resolvePermission).toBeDefined());
    unmount();

    await act(async () => {
      resolvePermission?.({
        status: "ready",
        permissions: ["company.view"],
      });
      await Promise.resolve();
    });
  });

  it("ignores a rejected permission response after the app unmounts", async () => {
    appMocks.permissionMode = "defer";
    const { unmount } = render(<App />);
    await signIn();
    await waitFor(() => expect(rejectPermission).toBeDefined());
    unmount();

    await act(async () => {
      rejectPermission?.(new Error("Permission source failed."));
      await Promise.resolve();
    });
  });

  it("loads the invoice builder, system-state prototype, and development gallery routes", async () => {
    render(<App />);
    await signIn();

    fireEvent.click(screen.getByRole("link", { name: "Invoices" }));
    await screen.findByRole("heading", { name: "Invoices" });
    fireEvent.click(screen.getByRole("link", { name: "New invoice" }));
    expect(
      await screen.findByRole("heading", { name: "New sales invoice" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "System states" }));
    expect(
      await screen.findByRole("heading", { name: "System states" }),
    ).toBeVisible();
    expect(
      await screen.findByText("Your session has ended. Sign in again."),
    ).toBeVisible();

    window.history.pushState({}, "", "/_design");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(await screen.findByText("Neutral scale")).toBeVisible();
    await waitFor(() =>
      expect(document.title).toBe("Design system | Finance CRM"),
    );
  });

  it("shows and dismisses the existing idle warning after renewed activity", async () => {
    vi.useFakeTimers();
    render(<App />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(25 * 60 * 1000);
    });
    expect(
      screen.getByText("Your session will end soon due to inactivity."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect(
      screen.queryByText("Your session will end soon due to inactivity."),
    ).toBeNull();
  });

  it("ends an expired session and clears its stored identity", async () => {
    sessionStorage.setItem("finance-crm:token", "expired-session-token");
    sessionStorage.setItem("finance-crm:company", "C-101");
    sessionStorage.setItem("finance-crm:expires-at", "2000-01-01T00:00:00Z");
    appMocks.me.mockReturnValue(new Promise(() => {}));
    setPath("/dashboard");
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(
      screen.getByText("Your session has ended. Sign in again."),
    ).toBeVisible();
    expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
    expect(sessionStorage.getItem("finance-crm:company")).toBeNull();
  });
});
