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
        if (url.pathname === "/api/v1/sales/documents") {
          return new Response(JSON.stringify({ data: [], next_cursor: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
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
        if (url.pathname === "/api/v1/sales/documents") {
          return new Response(JSON.stringify({ data: [], next_cursor: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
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
          permissions={["accounting.report.view", "sales.view"]}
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
    expect(
      screen.queryByRole("heading", { name: "Cash flow" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Recent Activity" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Recent Invoices" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Payables ageing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Top Customers" }),
    ).toBeVisible();
    const topCustomers = screen.getByRole("region", { name: "Top Customers" });
    expect(within(topCustomers).getByText("Acme Retail")).toBeVisible();
    expect(
      within(topCustomers).getByTitle("Exact value: ₹ 600.00"),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Open Top Customers" }),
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
    expect(
      screen.getByRole("link", { name: "View all Invoices" }),
    ).toHaveAttribute("href", "/invoices");
    expect(screen.queryByText(/Revenue Target/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Financial Flow" }),
    ).not.toBeInTheDocument();
    const invoiceOverview = screen.getByRole("region", {
      name: "Invoice Overview",
    });
    expect(within(invoiceOverview).getByText("Paid Invoices")).toBeVisible();
    expect(within(invoiceOverview).getByText("Overdue")).toBeVisible();
    expect(within(invoiceOverview).getByText("Pending")).toBeVisible();
    expect(within(invoiceOverview).getByText("Cancelled")).toBeVisible();
  });

  it("counts invoice statuses and percentages across cursor pages", async () => {
    const invoices = [
      {
        id: "paid",
        status: "issued",
        paid_amount: "100.00",
        balance: "0.00",
        due_date: "2026-11-20",
      },
      {
        id: "pending",
        status: "issued",
        paid_amount: "0.00",
        balance: "100.00",
        due_date: "2026-12-20",
      },
      {
        id: "overdue",
        status: "issued",
        paid_amount: "0.00",
        balance: "100.00",
        due_date: "2026-11-10",
      },
      {
        id: "cancelled",
        status: "cancelled",
        paid_amount: "0.00",
        balance: "100.00",
        due_date: "2026-11-20",
      },
    ].map((invoice) => ({
      document_type: "sales_invoice",
      document_date: "2026-11-05",
      party_id: "party-1",
      totals: { grand_total: "100.00" },
      ...invoice,
    }));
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
        if (url.pathname === "/api/v1/sales/documents") {
          const secondPage = url.searchParams.get("cursor") === "page-2";
          return new Response(
            JSON.stringify({
              data: secondPage ? invoices.slice(2) : invoices.slice(0, 2),
              next_cursor: secondPage ? null : "page-2",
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

    const invoiceOverview = await screen.findByRole("region", {
      name: "Invoice Overview",
    });
    expect(
      await within(invoiceOverview).findAllByText("25% of total"),
    ).toHaveLength(4);
    const paid = await within(invoiceOverview).findByRole("link", {
      name: /Paid Invoices/,
    });
    expect(paid).toHaveTextContent("1");
    expect(paid).toHaveTextContent("25% of total");
    expect(paid).toHaveAttribute(
      "href",
      "/invoices?status=issued&payment_status=paid",
    );
    for (const [label, destination] of [
      ["Pending", "/invoices?status=issued&payment_status=pending"],
      ["Overdue", "/invoices?status=issued&payment_status=overdue"],
      ["Cancelled", "/invoices?view=cancelled"],
    ]) {
      const card = within(invoiceOverview).getByRole("link", {
        name: new RegExp(label),
      });
      expect(card).toHaveTextContent("1");
      expect(card).toHaveTextContent("25% of total");
      expect(card).toHaveAttribute("href", destination);
    }
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("cursor=page-2"),
      expect.anything(),
    );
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
    const overdueLink = within(attention).getByRole("link", {
      name: /Overdue invoices/,
    });
    expect(overdueLink).toHaveAttribute(
      "href",
      "/invoices?status=issued&attention=overdue",
    );
    expect(overdueLink).toHaveTextContent("1");
    expect(
      within(attention).getByRole("link", { name: /Draft invoices/ }),
    ).toHaveAttribute("href", "/invoices?status=draft");
    const cancelledLink = within(attention).getByRole("link", {
      name: /Cancelled Invoices/,
    });
    expect(cancelledLink).toHaveAttribute("href", "/invoices?view=cancelled");
    await waitFor(() => expect(cancelledLink).toHaveTextContent("0"));
  });

  it("keeps payables ageing and cash flow hidden when their metrics are available", async () => {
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
      payables_aging: {
        available: true,
        value: [
          { bucket: "current", invoice_count: 1, amount: "840.00" },
          { bucket: "1_30", invoice_count: 0, amount: "0.00" },
          { bucket: "31_60", invoice_count: 0, amount: "0.00" },
          { bucket: "61_90", invoice_count: 0, amount: "0.00" },
          { bucket: "over_90", invoice_count: 0, amount: "0.00" },
        ],
      },
    });

    renderDashboard();

    await screen.findByRole("heading", { name: "Total Revenue" });
    expect(
      screen.queryByRole("heading", { name: "Payables ageing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Cash flow" }),
    ).not.toBeInTheDocument();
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

  it("shows the empty recent activity state", async () => {
    renderDashboard();

    expect(
      await screen.findByText("No activity for this period."),
    ).toBeVisible();
  });

  it("keeps the removed widgets out of the dashboard loading state", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );

    renderDashboard();

    expect(
      document.querySelector(".dashboard-body[aria-busy='true']"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Payables ageing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Cash flow" }),
    ).not.toBeInTheDocument();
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
      "The service is temporarily unavailable. Please try again shortly.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", { name: "Total Revenue" }),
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
      await screen.findByRole("link", { name: "Open Top Customers" }),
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

  it("shows needs-tax-review attention items and links to parties", async () => {
    stubDashboardMetrics({
      attention_items: {
        available: true,
        value: [
          { type: "needs_tax_review", document_id: "doc-1" },
          { type: "needs_tax_review", document_id: "doc-2" },
          { type: "other" },
        ],
      },
    });

    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={["accounting.report.view", "party.view", "sales.view"]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: /Overdue invoices/ });
    const attention = screen.getByRole("region", { name: "Needs attention" });
    const taxReview = await within(attention).findByRole("link", {
      name: /Documents needing tax review/,
    });
    expect(taxReview).toHaveAttribute("href", "/masters/parties");
    expect(taxReview).toHaveTextContent("2");
  });
});
