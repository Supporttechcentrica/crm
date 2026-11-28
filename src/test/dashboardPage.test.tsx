import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../features/shell/DashboardPage";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

describe("dashboard page", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-bearer");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const companyId =
          new Headers(init?.headers).get("X-Company-ID") ?? "company-1";
        return new Response(
          JSON.stringify(dashboardSummaryFixture(companyId)),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("shows grouped live finance metrics alongside the dashboard reports", async () => {
    const { container } = render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "CGST ₹ 45.00 · SGST ₹ 45.00 · IGST ₹ 0.00 · Cess ₹ 0.00",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Your finance snapshot" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Create invoice" }),
    ).toHaveAttribute("href", "/invoices/new");
    expect(container.querySelectorAll(".dashboard-summary-group")).toHaveLength(
      3,
    );
    expect(container.querySelectorAll(".dashboard-summary-item")).toHaveLength(
      12,
    );
    expect(
      screen.getByRole("heading", { name: "Sales activity" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Account balances" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Other activity" }),
    ).toBeVisible();
    expect(container.querySelector(".dashboard-layout")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Needs attention" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Cash flow" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Recent activity" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Top Customers" }),
    ).toBeVisible();
    expect(screen.getByText("Acme Retail")).toBeVisible();
    expect(screen.getByText("Outstanding: ₹ 600.00")).toBeVisible();
    expect(screen.getByText("#1")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "View all customers" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("22 Invoice")).not.toBeInTheDocument();
    expect(screen.getAllByText("₹ 90.00")).toHaveLength(3);
    expect(
      screen.getAllByText("This data is not available from the backend yet.")
        .length,
    ).toBeGreaterThan(1);
    expect(screen.queryByText(/Sample Customer/)).not.toBeInTheDocument();
  });

  it("links attention items to the matching invoice views", async () => {
    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view", "sales.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Needs attention" });
    expect(
      screen.getByRole("link", { name: /Pending approvals/ }),
    ).toHaveAttribute(
      "href",
      "/invoices?status=draft&attention=pending-approval",
    );
    expect(
      screen.getByRole("link", { name: /Draft invoices/ }),
    ).toHaveAttribute("href", "/invoices?status=draft");
    expect(
      screen.getByRole("link", { name: /Invoices without due date/ }),
    ).toHaveAttribute(
      "href",
      "/invoices?status=issued&attention=no-due-date",
    );
  });

  it("shows quick actions only for actions the current role may perform", async () => {
    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={[
            "accounting.report.view",
            "accounting.manage",
            "sales.manage",
            "party.manage",
            "product.manage",
            "data_exchange.view",
          ]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("navigation", { name: "Quick actions" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Create Invoice/ }),
    ).toHaveAttribute("href", "/invoices/new?type=sales_invoice");
    expect(
      screen.getByRole("link", { name: /Create Proforma Invoice/ }),
    ).toHaveAttribute("href", "/invoices/new?type=sales_proforma");
    expect(screen.getByRole("link", { name: /Add Customer/ })).toHaveAttribute(
      "href",
      "/masters/parties/new",
    );
    expect(screen.getByRole("link", { name: /Add Product/ })).toHaveAttribute(
      "href",
      "/masters/items/new",
    );
    expect(screen.getByRole("link", { name: /Export Data/ })).toHaveAttribute(
      "href",
      "/masters/data-exchange",
    );
    expect(
      screen.getByRole("link", { name: /Journal Vouchers/ }),
    ).toHaveAttribute("href", "/accounting/journals/new");
  });

  it("links top-customer rows only when party viewing is permitted", async () => {
    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view", "party.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("link", { name: "View all customers" }),
    ).toHaveAttribute("href", "/masters/parties");
    expect(
      screen.getByRole("link", { name: /Acme Retail.*Outstanding: ₹ 600\.00/ }),
    ).toHaveAttribute("href", "/masters/parties/party-1");
  });

  it("hides quick actions when permission data is missing or unavailable", async () => {
    const { rerender } = render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Receivables ageing" });
    expect(
      screen.queryByRole("navigation", { name: "Quick actions" }),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view", "sales.manage"]}
          permissionsAvailable={false}
        />
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole("navigation", { name: "Quick actions" }),
    ).not.toBeInTheDocument();
  });

  it("shows billed-sales and collections trends with bounded period filters", async () => {
    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("group", {
        name: "Billed sales and collections over time",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Financial Flow" }),
    ).toBeVisible();
    expect(screen.getAllByText("Billed sales").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Collections").length).toBeGreaterThan(1);
    expect(
      screen.getByText(
        "The current backend provides billed-sales and collections trends; it does not provide an expense trend.",
      ),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "5D" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-11-23");
      expect(String(input)).toContain("to_date=2026-11-27");
    });

    fireEvent.click(screen.getByRole("button", { name: "1Y" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2025-12-01");
      expect(String(input)).toContain("include_all_financial_years=true");
    });

    fireEvent.click(screen.getByRole("button", { name: "FY" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-04-01");
      expect(String(input)).toContain("financial_year_id=fy-2026");
    });
  });
});
