import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignPage } from "../features/design/DesignPage";
import { PermissionGate } from "../features/permissions/PermissionGate";
import { AppShell } from "../features/shell/AppShell";
import { MockPermissionSource } from "../shared/permissions";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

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

  it("highlights Invoices in the sidebar on the invoice list", () => {
    render(
      <MemoryRouter initialEntries={["/invoices"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={["sales.view"]}
        />
      </MemoryRouter>,
    );

    const invoicesLink = screen.getByRole("link", { name: "Invoices" });
    expect(invoicesLink).toHaveAttribute("aria-current", "page");
    expect(invoicesLink).toHaveClass("active");
    expect(invoicesLink.querySelector(".nav-icon svg")).toBeInTheDocument();
  });

  it("highlights Cancelled Invoices for its dedicated invoice view", () => {
    render(
      <MemoryRouter initialEntries={["/invoices?view=cancelled"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={["sales.view"]}
        />
      </MemoryRouter>,
    );

    const invoicesLink = screen.getByRole("link", { name: "Invoices" });
    const cancelledInvoicesLink = screen.getByRole("link", {
      name: "Cancelled Invoices",
    });
    expect(invoicesLink).not.toHaveAttribute("aria-current", "page");
    expect(cancelledInvoicesLink).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("heading", { name: "Cancelled Invoices" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Create Invoice" }),
    ).not.toBeInTheDocument();
  });

  it("moves focus from the loading heading to the loaded page heading", async () => {
    const renderInvoiceShell = (heading: string) => (
      <MemoryRouter initialEntries={["/invoices/new"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <h1 tabIndex={-1}>{heading}</h1>
        </AppShell>
      </MemoryRouter>
    );
    const { rerender } = render(renderInvoiceShell("Loading invoice"));

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Loading invoice" }),
      ).toHaveFocus(),
    );

    rerender(renderInvoiceShell("Create tax invoice"));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Create tax invoice" }),
      ).toHaveFocus(),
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
    expect(container.querySelector(".topbar-user")).toHaveAccessibleName(
      "Finance Admin",
    );
    expect(
      screen.getByRole("heading", { name: "Dashboard" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".page-header")).toHaveClass("sr-only");
    expect(screen.getByText("Workspace content")).toBeVisible();
  });

  it("shows a sign-out action as part of the primary navigation", () => {
    const onLogout = vi.fn();
    const { container } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell userName="Finance Admin" onLogout={onLogout} />
      </MemoryRouter>,
    );

    const signOutButton = screen.getByRole("button", { name: "Sign out" });
    expect(
      container.querySelector('nav[aria-label="Primary navigation"]'),
    ).toContainElement(signOutButton);
    fireEvent.click(signOutButton);
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it("uses a unique navigation icon for every visible item and marks the active route", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/masters/customers"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={[
            "party.view",
            "master.view",
            "data_exchange.view",
            "members.view",
            "financial_year.view",
            "company.view",
            "sales.view",
            "payment.view",
            "accounting.view",
          ]}
        />
      </MemoryRouter>,
    );

    const iconElements = Array.from(
      container.querySelectorAll("[data-nav-icon]"),
    );
    const icons = iconElements.map((element) =>
      element.getAttribute("data-nav-icon"),
    );
    expect(new Set(icons).size).toBe(icons.length);
    expect(iconElements.every((element) => element.querySelector("svg"))).toBe(
      true,
    );

    const customersLink = screen.getByRole("link", { name: "Customers" });
    expect(customersLink).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["/invoices/new?type=sales_invoice", "Create Invoice", "Sales"],
    ["/invoices/doc-1", "Invoice", "Sales"],
    ["/invoices/doc-1/edit", "Edit Invoice", "Sales"],
    ["/money/receipts/new", "Record Payment", "Money"],
  ])("shows shell metadata for %s", (path, title, group) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("navigation", { name: "Breadcrumbs" }),
    ).toHaveTextContent(`${group}/${title}`);
    expect(screen.queryByText("Page not found")).not.toBeInTheDocument();
  });

  it.each([
    ["/dashboard", "Your complete financial overview at a glance."],
    ["/invoices", "Create, manage and track your invoices effortlessly."],
    [
      "/masters/customers",
      "Manage customer relationships and billing information seamlessly.",
    ],
    [
      "/masters/customers/new",
      "Build stronger connections, one customer at a time.",
    ],
    [
      "/masters/vendors",
      "Simplify vendor management and financial transactions.",
    ],
    [
      "/masters/reference-data",
      "Simplify tax management and stay GST compliant.",
    ],
    ["/money/receipts", "Stay updated with every incoming payment."],
    [
      "/money/receipts/new",
      "Add a payment and choose which invoices it covers.",
    ],
    ["/accounting", "Track every payment with accuracy and confidence."],
    ["/insights", "Compare financial performance, working capital and risk."],
  ])("shows the requested page description on %s", (path, description) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByText(description)).toBeInTheDocument();
  });

  it("omits the journal list tagline", () => {
    render(
      <MemoryRouter initialEntries={["/accounting/journals"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Journal vouchers" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Record daily transactions with precision and ease."),
    ).not.toBeInTheDocument();
  });

  it("does not render the duplicate shell page header on the invoice builder", () => {
    render(
      <MemoryRouter initialEntries={["/invoices/new?type=sales_invoice"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <h1>Create sales invoice</h1>
        </AppShell>
      </MemoryRouter>,
    );

    expect(document.querySelector(".page-header")).not.toBeInTheDocument();
  });

  it("keeps journal voucher pages free of duplicate shell headings", () => {
    render(
      <MemoryRouter initialEntries={["/accounting/journals/new"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <h2></h2>
        </AppShell>
      </MemoryRouter>,
    );

    expect(document.querySelector(".page-header")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "" }),
    ).toBeInTheDocument();
  });

  it("uses a stable avatar fallback for an empty display name", () => {
    render(
      <MemoryRouter>
        <AppShell userName=" " onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Primary navigation")).toBeVisible();
    expect(document.querySelector(".topbar-avatar")).toHaveTextContent("?");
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
    fireEvent.click(container.querySelector(".topbar-user")!);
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
    fireEvent.click(container.querySelector(".topbar-user")!);
    expect(screen.getByText("Session expires in about 5 min")).toBeVisible();

    rerender(renderShell("invalid-date"));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
    rerender(renderShell(new Date(Date.now() + 16 * 60_000).toISOString()));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
    rerender(renderShell(new Date(Date.now() - 60_000).toISOString()));
    expect(screen.queryByText(/Session expires in about/)).toBeNull();
  });

  it("keeps live dashboard routes free of prototype controls", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppShell
          userName="Finance Admin"
          onLogout={vi.fn()}
          permissions={[
            "sales.view",
            "payment.view",
            "purchase.view",
            "accounting.report.view",
            "approval.view",
            "compliance.view",
            "party.view",
          ]}
        >
          <div>Dashboard route content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText("Dashboard route content")).toBeVisible();
    expect(
      screen.queryByRole("group", { name: "Preview dashboard state" }),
    ).toBeNull();
    expect(screen.queryByText(/Prototype: sample data only/)).toBeNull();

    const dashboardLink = screen.getByRole("link", { name: /^Dashboard$/ });
    expect(dashboardLink).not.toHaveAttribute("aria-label");
    const invoiceLink = screen.getByRole("link", { name: /^Invoices$/ });
    const cancelledInvoicesLink = screen.getByRole("link", {
      name: /^Cancelled Invoices$/,
    });
    const receiptsLink = screen.getByRole("link", {
      name: /^Record Payment$/,
    });
    const vendorsLink = screen.getByRole("link", { name: /^Vendors$/ });
    expect(screen.getByRole("link", { name: /^Customers$/ })).toHaveAttribute(
      "href",
      "/masters/customers",
    );
    expect(vendorsLink).toHaveAttribute("href", "/masters/vendors");
    fireEvent.keyDown(dashboardLink, { key: "ArrowRight" });
    expect(invoiceLink).toHaveFocus();
    fireEvent.keyDown(invoiceLink, { key: "ArrowDown" });
    expect(cancelledInvoicesLink).toHaveFocus();
    fireEvent.keyDown(cancelledInvoicesLink, { key: "ArrowDown" });
    expect(receiptsLink).toHaveFocus();
    fireEvent.keyDown(dashboardLink, { key: "ArrowLeft" });
    expect(vendorsLink).toHaveFocus();
    dashboardLink.focus();
    fireEvent.keyDown(dashboardLink, { key: "Tab" });
    expect(dashboardLink).toHaveFocus();

    expect(screen.queryByText("Workspace")).not.toBeInTheDocument();
    const collapseMenu = screen.getByRole("button", { name: "Collapse menu" });
    expect(collapseMenu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(collapseMenu);
    expect(document.querySelector(".app-shell")).toHaveClass("is-collapsed");
    expect(document.querySelector(".brand-mark img")).toHaveAttribute(
      "src",
      "/centrica-sidebar-symbol.png",
    );
    expect(screen.getByRole("button", { name: "Expand menu" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(
      screen.getByRole("navigation", { name: "Primary navigation" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "aria-label",
      "Dashboard",
    );
    expect(
      screen
        .getByRole("link", { name: "Dashboard" })
        .querySelector(".nav-icon svg"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Expand menu" }));
    expect(document.querySelector(".app-shell")).not.toHaveClass(
      "is-collapsed",
    );
    expect(
      screen.getByRole("button", { name: "Collapse menu" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("renders party detail routes with the masters page title", () => {
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <div>Party detail</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Party Details" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Page not found" }),
    ).not.toBeInTheDocument();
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
        title="Audit trail"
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
