import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../features/shell/DashboardPage";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

describe("dashboard page", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-bearer");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname === "/api/v1/dashboard/recent-activity") {
          return new Response(
            JSON.stringify({ data: [], meta: { limit: 10 } }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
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

  function responseWithMetrics(
    init: RequestInit | undefined,
    metricOverrides: Record<string, unknown> = {},
  ) {
    const companyId =
      new Headers(init?.headers).get("X-Company-ID") ?? "company-1";
    const summary = dashboardSummaryFixture(companyId);
    return new Response(
      JSON.stringify({
        ...summary,
        metrics: { ...summary.metrics, ...metricOverrides },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  }

  function stubDashboardMetrics(metricOverrides: Record<string, unknown>) {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname === "/api/v1/dashboard/recent-activity") {
          return new Response(
            JSON.stringify({ data: [], meta: { limit: 10 } }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        return responseWithMetrics(init, metricOverrides);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  function renderDashboard() {
    return render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );
  }

  it("shows the current finance summary and dashboard widgets", async () => {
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
      await screen.findByRole("heading", { name: "Total Revenue" }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Revenue and invoice overview" }),
    ).toBeVisible();
    expect(container.querySelector(".dashboard-layout")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Needs attention" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cash flow" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Recent activity" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Recent Invoices" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Payables ageing" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Top Customers" }),
    ).toBeVisible();
    const topCustomers = screen.getByRole("region", { name: "Top Customers" });
    expect(within(topCustomers).getByText("Acme Retail")).toBeVisible();
    expect(within(topCustomers).getByText("₹ 600.00")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "View all customers" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Financial Flow" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Revenue Target/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sample Customer/)).not.toBeInTheDocument();
  });

  it("shows a revenue card and compact invoice overview without a target", async () => {
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Total Revenue" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Invoice Overview" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "View invoices" })).toHaveAttribute(
      "href",
      "/invoices",
    );
    expect(screen.queryByText(/Revenue Target/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Financial Flow" }),
    ).not.toBeInTheDocument();
    const invoiceOverview = screen.getByRole("region", {
      name: "Invoice Overview",
    });
    expect(within(invoiceOverview).getByText("Open invoices")).toBeVisible();
    expect(within(invoiceOverview).getByText("Overdue")).toBeVisible();
    expect(within(invoiceOverview).getByText("Draft invoices")).toBeVisible();
    expect(
      within(invoiceOverview).getByText("Pending approvals"),
    ).toBeVisible();
  });

  it("loads financial years and filters the dashboard summary by selection", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname === "/api/v1/financial-years") {
          return new Response(
            JSON.stringify([
              {
                id: "fy-2025",
                name: "FY 2025-26",
                start_date: "2025-04-01",
                end_date: "2026-03-31",
                status: "closed",
              },
              {
                id: "fy-2026",
                name: "FY 2026-27",
                start_date: "2026-04-01",
                end_date: "2027-03-31",
                status: "open",
                is_current: true,
              },
            ]),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        const companyId =
          new Headers(init?.headers).get("X-Company-ID") ?? "company-1";
        return new Response(
          JSON.stringify(dashboardSummaryFixture(companyId)),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard();

    const financialYearPicker = await screen.findByRole("button", {
      name: "Financial year",
    });
    expect(financialYearPicker).toHaveTextContent("FY 2026-27");

    fireEvent.click(financialYearPicker);
    fireEvent.click(await screen.findByRole("option", { name: "FY 2025-26" }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).includes("financial_year_id=fy-2025"),
        ),
      ).toBe(true);
    });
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
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(
      within(attention).getByRole("link", { name: /Pending approvals/ }),
    ).toHaveAttribute(
      "href",
      "/invoices?status=draft&attention=pending-approval",
    );
    expect(
      within(attention).getByRole("link", { name: /Draft invoices/ }),
    ).toHaveAttribute("href", "/invoices?status=draft");
    expect(
      within(attention).getByRole("link", {
        name: /Invoices without due date/,
      }),
    ).toHaveAttribute("href", "/invoices?status=issued&attention=no-due-date");
  });

  it("renders net cash flow for the selected period and preserves zero values", async () => {
    stubDashboardMetrics({
      cash_flow: {
        available: true,
        value: {
          amount: "0.00",
          comparison: {},
          basis: "Net posted journal movement.",
        },
        metric_type: "flow",
        currency: "INR",
        period: {
          from_date: "2026-11-01",
          to_date: "2026-11-27",
        },
      },
    });

    renderDashboard();

    expect(await screen.findByText("No net change")).toBeVisible();
    expect(screen.getAllByText("₹ 0.00").length).toBeGreaterThan(0);
    expect(screen.getByText("Net posted journal movement.")).toBeVisible();
    expect(screen.getByText("INR · 2026-11-01 to 2026-11-27")).toBeVisible();
  });

  it("renders normalized recent activity fields without exposing raw payloads", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname === "/api/v1/dashboard/recent-activity") {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "invoice-88",
                  type: "invoice_generated",
                  title: "Invoice generated",
                  description:
                    "Invoice INV-2026-0088 generated for Acme Traders",
                  occurred_at: "2026-11-27T09:30:00+05:30",
                  actor: { id: 12, name: "Asha Khan" },
                  entity: {
                    type: "invoice",
                    id: "88",
                    label: "SI-2026-27-000001",
                  },
                  related_entity: {
                    type: "customer",
                    id: "38",
                    label: "Acme Traders",
                  },
                  amount: { value: "25000.00", currency: "INR" },
                  payload: { sensitive_note: "must not render" },
                },
              ],
              meta: { limit: 10 },
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        return responseWithMetrics(init);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect(await screen.findByText("Invoice generated")).toBeVisible();
    expect(screen.getByText("Asha Khan", { exact: false })).toBeVisible();
    expect(
      screen.getByText(/Invoice INV-2026-0088 generated for Acme Traders/),
    ).toBeVisible();
    expect(screen.queryByText(/sensitive_note|must not render/)).toBeNull();
  });

  it("shows genuine empty states when supported feeds return empty arrays", async () => {
    stubDashboardMetrics({
      cash_flow: {
        value: null,
        available: false,
        reason: "no_data_in_period",
      },
      recent_activity: { value: [], available: true },
    });

    renderDashboard();

    expect(
      await screen.findByText("No posted data is available for this period."),
    ).toBeVisible();
    expect(screen.getByText("No activity for this period.")).toBeVisible();
    expect(
      screen.queryByText("The cash flow feed is not supported yet."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("The recent activity feed is not supported yet."),
    ).not.toBeInTheDocument();
  });

  it("shows not-supported cash flow state from the API", async () => {
    renderDashboard();

    expect(
      await screen.findByText("The cash flow feed is not supported yet."),
    ).toBeVisible();
    expect(
      screen.queryByText("You do not have permission to view this metric."),
    ).not.toBeInTheDocument();
  });

  it("shows permission-specific states instead of unsupported states", async () => {
    stubDashboardMetrics({
      cash_flow: {
        value: null,
        available: false,
        reason: "permission_required",
      },
      recent_activity: {
        value: null,
        available: false,
        reason: "permission_required",
      },
    });

    renderDashboard();

    expect(
      await screen.findByText(
        "You do not have permission to view this metric.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByText("The cash flow feed is not supported yet."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("The recent activity feed is not supported yet."),
    ).not.toBeInTheDocument();
  });

  it("shows the existing loading treatment for both dashboard cards", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );

    renderDashboard();

    expect(screen.getByRole("heading", { name: "Cash flow" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Recent activity" }),
    ).toBeVisible();
    expect(
      document.querySelector(".dashboard-body[aria-busy='true']"),
    ).toBeInTheDocument();
  });

  it("shows the dashboard API error and retries the summary request", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Dashboard service failed" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockImplementation(async (_input, init) => responseWithMetrics(init));
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Dashboard unavailable" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Dashboard service failed/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText("The cash flow feed is not supported yet."),
    ).toBeVisible();
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        String(input).includes("/api/v1/dashboard/summary"),
      ),
    ).toHaveLength(2);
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
      "/masters/customers/new",
    );
    expect(
      screen.queryByRole("link", { name: /Add Product/ }),
    ).not.toBeInTheDocument();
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
    ).toHaveAttribute("href", "/masters/customers");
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
});
