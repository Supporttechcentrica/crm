import { fireEvent, render, screen } from "@testing-library/react";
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
          onLogout={vi.fn()}
          companySwitcher={<div>Sample Company</div>}
        >
          <div>Workspace content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Finance workspace" }),
    ).toBeVisible();
    expect(screen.getByText("Dashboard")).toBeVisible();
    expect(screen.getByText("Workspace content")).toBeVisible();
  });

  it("formats the server-provided last login timestamp", () => {
    const { container } = render(
      <MemoryRouter>
        <AppShell
          userName="Finance Admin"
          lastLoginAt="2026-11-16T10:00:00Z"
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );
    fireEvent.click(container.querySelector("summary")!);
    expect(screen.getByText(/Last login:/)).toBeVisible();
    expect(screen.getByText("16 Nov 2026, 3:30 pm IST")).toBeVisible();
  });

  it("renders no last-login element when the server omits it", () => {
    render(
      <MemoryRouter>
        <AppShell userName="Finance Admin" onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Last login:/)).not.toBeInTheDocument();
  });

  it("renders dashboard loading, empty and error states", () => {
    const { rerender } = render(<DashboardPage state="loading" />);
    expect(screen.getByText("Loading dashboard sample data.")).toBeVisible();
    expect(screen.getByLabelText("Dashboard content")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    rerender(<DashboardPage state="empty" />);
    expect(
      screen.getByText("No finance activity is available for this period."),
    ).toBeVisible();

    rerender(<DashboardPage state="error" />);
    expect(
      screen.getByText("Dashboard sample data could not be loaded."),
    ).toBeVisible();
  });

  it("renders sample dashboard KPIs, exact amount labels and widget alternatives", () => {
    const { container } = render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );
    expect(container.querySelectorAll(".stat-card")).toHaveLength(8);
    expect(
      screen.getByRole("link", {
        name: /Receivables.*₹ 18\.20L.*Exact amount: ₹ 18,20,450\.75/,
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(screen.getByText("View cash flow as table")).toBeVisible();
    expect(screen.getAllByText("Demo Finance User")).toHaveLength(2);
  });

  it("renders the design system sample page", () => {
    render(<DesignPage />);
    expect(
      screen.getByRole("heading", { name: "Design system" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Primary action" }),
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
