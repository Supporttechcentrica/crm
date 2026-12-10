import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DashboardPage } from "../features/shell/DashboardPage";
import {
  getDashboardSummary,
  getDashboardTopCustomers,
} from "../features/shell/dashboardSummaryDataSource";
import {
  MockSalesDataSource,
  resetSalesMockData,
} from "../features/sales/salesMockDataSource";
import type { SalesCreateInput } from "../features/sales/salesDataSource";
import { salesDocumentSchema } from "../features/sales/salesSchemas";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

describe("dashboard and sales API updates", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-bearer");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
    resetSalesMockData();
  });

  it("requests top customers for the selected period and normalizes customer IDs", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          period: { from_date: "2026-11-01", to_date: "2026-11-30" },
          as_of_date: "2026-12-01",
          sort_by: "revenue",
          currency: "INR",
          data: [
            {
              rank: 1,
              customer_id: 42,
              name: "Acme Ltd",
              invoice_count: 3,
              revenue: "15000.00",
              invoice_total: "18000.00",
              invoice_paid_amount: "12000.00",
              outstanding_amount: "6000.00",
              overdue_amount: "2000.00",
              payment_count: 2,
              payment_total: "12000.00",
            },
          ],
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await getDashboardTopCustomers("company-1", {
      from_date: "2026-11-01",
      to_date: "2026-11-30",
      as_of_date: "2026-12-01",
    });

    const [input, init] = fetchMock.mock.calls[0];
    const url = new URL(String(input), window.location.origin);
    expect(url.pathname).toBe("/api/v1/dashboard/top-customers");
    expect(url.searchParams.get("from_date")).toBe("2026-11-01");
    expect(url.searchParams.get("to_date")).toBe("2026-11-30");
    expect(url.searchParams.get("as_of_date")).toBe("2026-12-01");
    expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    expect(response.data[0]).toMatchObject({
      party_id: "42",
      revenue: "15000.00",
    });
  });

  it("accepts a summary response without embedded recent activity", async () => {
    const summary = dashboardSummaryFixture();
    const { recent_activity, ...metrics } = summary.metrics;
    expect(recent_activity).toBeDefined();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ...summary, metrics }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const result = await getDashboardSummary("company-1");

    expect(result.metrics).not.toHaveProperty("recent_activity");
  });

  it("displays top customers in net-revenue order from the dedicated endpoint", async () => {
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
        if (url.pathname === "/api/v1/dashboard/top-customers") {
          return new Response(
            JSON.stringify({
              period: { from_date: "2026-11-01", to_date: "2026-11-30" },
              as_of_date: "2026-12-01",
              sort_by: "revenue",
              currency: "INR",
              data: [
                {
                  rank: 1,
                  customer_id: 42,
                  name: "Acme Ltd",
                  invoice_count: 3,
                  revenue: "15000.00",
                  invoice_total: "18000.00",
                  invoice_paid_amount: "12000.00",
                  outstanding_amount: "300.00",
                  overdue_amount: "0.00",
                  payment_count: 2,
                  payment_total: "12000.00",
                },
                {
                  rank: 2,
                  customer_id: 43,
                  name: "Northwind Traders",
                  invoice_count: 2,
                  revenue: "10000.00",
                  invoice_total: "12000.00",
                  invoice_paid_amount: "5000.00",
                  outstanding_amount: "900.00",
                  overdue_amount: "0.00",
                  payment_count: 1,
                  payment_total: "5000.00",
                },
              ],
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        if (
          url.pathname === "/api/v1/sales/documents" ||
          url.pathname === "/api/v1/invoices"
        ) {
          return new Response(JSON.stringify({ data: [], next_cursor: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.pathname === "/api/v1/financial-years") {
          return new Response(JSON.stringify({ data: [] }), {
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
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <DashboardPage
          companyId="company-1"
          permissions={[
            "accounting.report.view",
            "party.view",
            "sales.view",
            "payment.view",
          ]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    const firstCustomer = await screen.findByRole("link", {
      name: /Acme Ltd\. Revenue: ₹ 15,000\.00\. Outstanding: ₹ 300\.00\. Rank 1/,
    });
    await screen.findByRole("link", {
      name: /Northwind Traders\. Revenue: ₹ 10,000\.00\. Outstanding: ₹ 900\.00\. Rank 2/,
    });
    expect(screen.getByText("Outstanding: ₹ 300.00")).toBeVisible();
    expect(screen.getByText("Outstanding: ₹ 900.00")).toBeVisible();
    const customerLinks = screen
      .getAllByRole("link")
      .filter((link) =>
        link.getAttribute("href")?.startsWith("/masters/parties/"),
      );

    expect(customerLinks[0]).toBe(firstCustomer);
    const topCustomersRequest = fetchMock.mock.calls.find(([input]) =>
      String(input).includes("/api/v1/dashboard/top-customers"),
    );
    expect(topCustomersRequest).toBeDefined();
    expect(
      new URL(
        String(topCustomersRequest?.[0]),
        window.location.origin,
      ).searchParams.get("as_of_date"),
    ).toBe("2026-11-27");
  });

  it("accepts nullable payment display fields on sales documents", () => {
    const document = salesDocumentSchema.parse({
      id: 1,
      document_type: "sales_invoice",
      status: "issued",
      document_date: "2026-11-30",
      party_id: 42,
      payment_mode: null,
      payment_mode_name: null,
      payment_status: "partially_paid",
      due_status: "pending",
      paid_amount: "12000.00",
      paid_on: "2026-11-30",
    });

    expect(document).toMatchObject({
      payment_mode: null,
      payment_mode_name: null,
      payment_status: "partially_paid",
      due_status: "pending",
      paid_amount: "12000.00",
      paid_on: "2026-11-30",
    });
  });

  it("sorts mock sales documents newest-first by date and then ID", async () => {
    resetSalesMockData();
    const source = new MockSalesDataSource();
    const createQuote = (document_date: string): SalesCreateInput => ({
      document_type: "sales_quote",
      document_date,
      financial_year_id: "fake-fy-1",
      party_id: "fake-party-1",
      place_of_supply: "27",
      supply_category: "domestic",
      lines: [],
    });

    await source.create("company-1", createQuote("2026-12-01"));
    await source.create("company-1", createQuote("2026-11-01"));
    await source.create("company-1", createQuote("2026-12-01"));

    const result = await source.list("company-1", {});
    expect(result.data.map((row) => row.id)).toEqual([
      "fake-doc-4",
      "fake-doc-2",
      "fake-doc-1",
      "fake-doc-3",
    ]);
  });
});
