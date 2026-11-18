import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DesignPage } from "../features/design/DesignPage";
import { PermissionGate } from "../features/permissions/PermissionGate";
import { AppShell, DashboardPage } from "../features/shell/AppShell";
import { MockPermissionSource } from "../shared/permissions";

describe("ui foundations", () => {
  it("renders the app shell with navigation and a company switcher", () => {
    render(
      <MemoryRouter>
        <AppShell
          userName="Finance Admin"
          companyName="Prime Ledger"
          onLogout={vi.fn()}
          companySwitcher={<div>Prime Ledger</div>}
        >
          <div>Workspace content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText("Finance workspace")).toBeVisible();
    expect(screen.getByText("Dashboard")).toBeVisible();
    expect(screen.getByText("Workspace content")).toBeVisible();
  });

  it("renders the server-provided last login timestamp", () => {
    render(
      <MemoryRouter>
        <AppShell
          userName="Finance Admin"
          companyName="Prime Ledger"
          lastLoginAt="2026-11-16T10:00:00Z"
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Last login: 2026-11-16T10:00:00Z")).toBeVisible();
  });

  it("renders no last-login element when the server omits it", () => {
    render(
      <MemoryRouter>
        <AppShell
          userName="Finance Admin"
          companyName="Prime Ledger"
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Last login:/)).not.toBeInTheDocument();
  });

  it("renders dashboard loading, empty and error states", () => {
    const { rerender } = render(<DashboardPage state="loading" />);
    expect(screen.getByText("Loading dashboard…")).toBeVisible();
    expect(screen.getByLabelText("Dashboard content")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    rerender(<DashboardPage state="empty" />);
    expect(
      screen.getByText("No finance activity is available for this period."),
    ).toBeVisible();

    rerender(<DashboardPage state="error" />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Dashboard data could not be loaded.",
    );
  });

  it("renders the design system sample page", () => {
    render(<DesignPage />);
    expect(screen.getByText("Design tokens and core components")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Primary button" }),
    ).toBeVisible();
  });

  it("shows a permission denial when access is missing", () => {
    render(
      <PermissionGate permissions={["company.view"]} required="audit.view">
        <div>Allowed content</div>
      </PermissionGate>,
    );

    expect(
      screen.getByText("You do not have access to this feature."),
    ).toBeVisible();
  });

  it("returns a ready permission set for the mock source", async () => {
    const result = await new MockPermissionSource().getEffectivePermissions(
      "C-1001",
    );
    expect(result.status).toBe("ready");
    expect(result.permissions).toContain("audit.view");
  });
});
