import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DesignPage } from "../features/design/DesignPage";
import { PermissionGate } from "../features/permissions/PermissionGate";
import { AppShell, DashboardPage } from "../features/shell/AppShell";
import { MockPermissionSource } from "../shared/permissions";

describe("ui foundations", () => {
  it("shows Sales navigation only when sales.view is available", () => {
    const renderShell = (permissions?: Array<"sales.view">) => (
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={permissions}
        />
      </MemoryRouter>
    );
    const { rerender } = render(renderShell());
    expect(
      screen.queryByRole("link", { name: "Invoices" }),
    ).not.toBeInTheDocument();

    rerender(renderShell(["sales.view"]));
    expect(screen.getByRole("link", { name: "Invoices" })).toHaveAttribute(
      "href",
      "/invoices",
    );
  });

  it("shows Financial years navigation only with a year permission", () => {
    const renderShell = (
      permissions: Array<"financial_year.view" | "financial_year.manage">,
    ) => (
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={permissions}
        />
      </MemoryRouter>
    );
    const { rerender } = render(renderShell([]));
    expect(
      screen.queryByRole("link", { name: "Financial years" }),
    ).not.toBeInTheDocument();

    rerender(renderShell(["financial_year.view"]));
    expect(screen.getByRole("link", { name: "Financial years" })).toBeVisible();
  });

  it("shows Company settings navigation only with company access", () => {
    const renderShell = (
      permissions: Array<"company.view" | "company.manage">,
    ) => (
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={permissions}
        />
      </MemoryRouter>
    );
    const { rerender } = render(renderShell([]));
    expect(
      screen.queryByRole("link", { name: "Company settings" }),
    ).not.toBeInTheDocument();

    rerender(renderShell(["company.view"]));
    expect(
      screen.getByRole("link", { name: "Company settings" }),
    ).toHaveAttribute("href", "/admin/company-settings");
  });

  it("renders the app shell with navigation and a company switcher", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          companySwitcher={<div>Sample Company</div>}
        >
          <div>Workspace content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Dashboard" })).toBeVisible();
    expect(container.querySelector(".user-menu summary")).toHaveAccessibleName(
      "Finance Admin",
    );
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByText("Workspace content")).toBeVisible();
  });

  it.each([
    ["/invoices/new?type=sales_invoice", "New invoice"],
    ["/invoices/doc-1", "Invoice"],
    ["/invoices/doc-1/edit", "Edit invoice"],
  ])("shows sales shell metadata for %s", (path, title) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("navigation", { name: "Breadcrumbs" }),
    ).toHaveTextContent(`Sales/${title}`);
    expect(screen.queryByText("Page not found")).not.toBeInTheDocument();
  });

  it("uses a stable avatar fallback for an empty display name", () => {
    render(
      <MemoryRouter>
        <AppShell userName=" " onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Primary navigation")).toBeVisible();
    expect(document.querySelector(".avatar")).toHaveTextContent("U");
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

  it("shows a countdown only for a valid session expiry within fifteen minutes", () => {
    const renderShell = (expiresAt?: string) => (
      <MemoryRouter>
        <AppShell
          userName="Finance Admin"
          expiresAt={expiresAt}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    );
    const { container, rerender } = render(
      renderShell(new Date(Date.now() + 5 * 60_000).toISOString()),
    );
    fireEvent.click(container.querySelector("summary")!);
    expect(screen.getByText("Session expires in about 5 min")).toBeVisible();

    rerender(renderShell("invalid-date"));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
    rerender(renderShell(new Date(Date.now() + 16 * 60_000).toISOString()));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
    rerender(renderShell(new Date(Date.now() - 60_000).toISOString()));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
  });

  it("drives dashboard preview states and shell navigation controls", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={["sales.view"]}
        >
          <DashboardPage />
        </AppShell>
      </MemoryRouter>,
    );

    const stateControl = screen.getByRole("group", {
      name: "Preview dashboard state",
    });
    fireEvent.click(screen.getByRole("button", { name: "Loading" }));
    expect(screen.getByText("Loading dashboard sample data.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Empty" }));
    expect(
      screen.getByText("No finance activity is available for this period."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Error" }));
    expect(
      screen.getByText("Dashboard sample data could not be loaded."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Normal" }));
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Recent activity table" }),
    ).toHaveAttribute("tabindex", "0");

    const dashboardLink = screen.getByRole("link", { name: /^Dashboard$/ });
    expect(dashboardLink).not.toHaveAttribute("aria-label");
    const executiveLink = screen.getByRole("link", {
      name: /^Executive view$/,
    });
    const systemStatesLink = screen.getByRole("link", {
      name: /^System states$/,
    });
    const invoiceLink = screen.getByRole("link", { name: /^Invoices$/ });
    const receiptsLink = screen.getByRole("link", { name: /^Receipts$/ });
    fireEvent.keyDown(dashboardLink, { key: "ArrowRight" });
    expect(invoiceLink).toHaveFocus();
    fireEvent.keyDown(invoiceLink, { key: "ArrowDown" });
    expect(receiptsLink).toHaveFocus();
    fireEvent.keyDown(dashboardLink, { key: "ArrowLeft" });
    expect(systemStatesLink).toHaveFocus();
    fireEvent.keyDown(dashboardLink, { key: "End" });
    expect(systemStatesLink).toHaveFocus();
    fireEvent.keyDown(systemStatesLink, { key: "Home" });
    expect(dashboardLink).toHaveFocus();
    fireEvent.keyDown(executiveLink, { key: "ArrowRight" });
    expect(systemStatesLink).toHaveFocus();
    dashboardLink.focus();
    fireEvent.keyDown(dashboardLink, { key: "Tab" });
    expect(dashboardLink).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    expect(document.querySelector(".app-shell")).toHaveClass("is-collapsed");
    const expandButton = screen.getByRole("button", {
      name: "Expand sidebar",
    });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "aria-label",
      "Dashboard",
    );
    fireEvent.click(expandButton);
    expect(document.querySelector(".app-shell")).not.toHaveClass(
      "is-collapsed",
    );
    expect(stateControl).toBeVisible();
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
    expect(screen.getByText("₹ 18.20L")).toHaveAttribute(
      "title",
      "Exact amount: ₹ 18,20,450.75",
    );
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(screen.getByText("View cash flow as table")).toBeVisible();
    expect(screen.getAllByText("Demo Finance User")).toHaveLength(2);
  });

  it("renders the design system sample page", () => {
    render(
      <MemoryRouter initialEntries={["/_design"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <DesignPage />
        </AppShell>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Design system" }),
    ).toBeVisible();
    expect(
      screen.getAllByRole("button", { name: "Primary action" }),
    ).toHaveLength(3);
  });

  it("shows a permission denial when access is missing", () => {
    render(
      <PermissionGate
        permissions={["company.view"]}
        permissionsAvailable={true}
        required="audit.view"
      >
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
