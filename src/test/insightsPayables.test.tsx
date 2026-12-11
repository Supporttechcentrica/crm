import { createElement } from "react";
import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkingCapitalSection } from "../features/insights/InsightsSections";
import {
  getOutstandingPayablesPage,
  getVendorJournalHistory,
  type OutstandingPayable,
} from "../features/insights/insightsPayablesDataSource";
import { buildInsightsModel } from "../features/insights/insightsModel";
import {
  useInsightsOutstandingPayables,
  type InsightsVendorJournalHistory,
} from "../features/insights/useInsightsPayables";
import type { DashboardSummary } from "../features/shell/dashboardSummaryDataSource";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function payableRow(id: number, vendorId: number): OutstandingPayable {
  return {
    id: String(id),
    vendor_id: String(vendorId),
    document_number: `PUR-${id}`,
    document_date: "2026-12-10",
    due_date: "2026-12-11",
    grand_total: "5000.00",
    balance: "5000.00",
    paid_amount: "0.00",
    tds_adjusted_amount: "0.00",
    days_overdue: 0,
    aging_bucket: "current",
    party: {
      id: String(vendorId),
      display_name: `Vendor ${vendorId}`,
      email: null,
    },
  };
}

describe("Insights payable rows and vendor JV history", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    vi.stubEnv("VITE_USE_MOCK_API", "false");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    sessionStorage.clear();
  });

  it("requests nested outstanding-aging cursor pages with company auth", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          direction: "payable",
          as_of_date: "2026-12-11",
          data: {
            data: [payableRow(310, 17)],
            next_cursor: "cursor-2",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          direction: "payable",
          as_of_date: "2026-12-11",
          data: {
            data: [payableRow(311, 18)],
            next_cursor: null,
          },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getOutstandingPayablesPage("company-1", "2026-12-11"),
    ).resolves.toMatchObject({
      data: [{ id: "310", vendor_id: "17", balance: "5000.00" }],
      nextCursor: "cursor-2",
    });
    await expect(
      getOutstandingPayablesPage("company-1", "2026-12-11", "cursor-2"),
    ).resolves.toMatchObject({
      data: [{ id: "311", vendor_id: "18" }],
      nextCursor: null,
    });

    const requests = fetchMock.mock.calls.map(([url, init]) => ({
      url: new URL(String(url), "http://localhost"),
      headers: new Headers(init?.headers),
    }));
    expect(requests.map(({ url }) => url.pathname)).toEqual([
      "/api/v1/payments/outstanding-aging",
      "/api/v1/payments/outstanding-aging",
    ]);
    expect(requests[0]?.url.searchParams.get("direction")).toBe("payable");
    expect(requests[0]?.url.searchParams.get("as_of_date")).toBe("2026-12-11");
    expect(requests[0]?.url.searchParams.get("per_page")).toBe("25");
    expect(requests[1]?.url.searchParams.get("cursor")).toBe("cursor-2");
    for (const request of requests) {
      expect(request.headers.get("Authorization")).toBe("Bearer test-token");
      expect(request.headers.get("X-Company-ID")).toBe("company-1");
    }
  });

  it("loads every vendor and requests each vendor's paginated JV list", async () => {
    const requests: Array<{ url: URL; headers: Headers }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        requests.push({ url, headers: new Headers(init?.headers) });
        if (url.pathname === "/api/v1/vendors") {
          if (url.searchParams.get("page") === "2") {
            return jsonResponse({
              current_page: 2,
              data: [
                {
                  id: 19,
                  display_name: "Vendor 19",
                  type: "vendor",
                  is_active: true,
                },
              ],
              last_page: 2,
            });
          }
          return jsonResponse({
            current_page: 1,
            data: [
              {
                id: 17,
                display_name: "Vendor 17",
                type: "vendor",
                is_active: true,
              },
              {
                id: 18,
                display_name: "Vendor 18",
                type: "vendor",
                is_active: true,
              },
            ],
            last_page: 2,
          });
        }
        if (url.pathname === "/api/v1/vendors/17/journal-vouchers") {
          return jsonResponse({
            data: [
              {
                id: 245,
                vendor_party_document_id: 91,
                document_number: "JV/26-27/0001",
                reference: "VENDOR-INV-118",
                status: "posted",
                vendor_party_document: { id: 91, invoice_no: "VENDOR-INV-118" },
              },
            ],
            meta: { last_page: 1 },
          });
        }
        if (url.pathname === "/api/v1/vendors/19/journal-vouchers") {
          return jsonResponse({
            data: [
              {
                id: 246,
                vendor_party_document_id: 92,
                document_number: "JV/26-27/0002",
                reference: "VENDOR-INV-120",
                status: "draft",
                vendor_party_document: { id: 92, invoice_no: "VENDOR-INV-120" },
              },
            ],
            meta: { last_page: 1 },
          });
        }
        return jsonResponse({ data: [], meta: { last_page: 1 } });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const history = await getVendorJournalHistory("company-1");

    expect(history).toMatchObject([
      {
        vendorId: "17",
        vendorName: "Vendor 17",
        vouchers: [
          {
            id: "245",
            reference_no: "JV/26-27/0001",
            description: "VENDOR-INV-118",
            status: "posted",
            party_id: "17",
          },
        ],
      },
      { vendorId: "18", vendorName: "Vendor 18", vouchers: [] },
      {
        vendorId: "19",
        vendorName: "Vendor 19",
        vouchers: [
          {
            id: "246",
            reference_no: "JV/26-27/0002",
            description: "VENDOR-INV-120",
            status: "draft",
            party_id: "19",
          },
        ],
      },
    ]);

    const vendorRequests = requests.filter(
      ({ url }) => url.pathname === "/api/v1/vendors",
    );
    expect(vendorRequests).toHaveLength(2);
    expect(vendorRequests[0]?.url.searchParams.get("per_page")).toBe("100");
    expect(vendorRequests[0]?.url.searchParams.get("direction")).toBe("asc");
    expect(vendorRequests[1]?.url.searchParams.get("page")).toBe("2");
    expect(
      requests.filter(({ url }) => url.pathname.endsWith("/journal-vouchers")),
    ).toHaveLength(3);
    for (const request of requests) {
      expect(request.headers.get("Authorization")).toBe("Bearer test-token");
      expect(request.headers.get("X-Company-ID")).toBe("company-1");
    }
  });

  it("loads the next bill page only when requested", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: { data: [payableRow(310, 17)], next_cursor: "cursor-2" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: { data: [payableRow(311, 17)], next_cursor: null },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useInsightsOutstandingPayables(
        "company-1",
        "2026-12-11",
        "summary-1",
        true,
      ),
    );
    await waitFor(() => expect(result.current?.state.status).toBe("loaded"));
    if (!result.current || result.current.state.status !== "loaded") {
      throw new Error("Payable bill rows did not load.");
    }
    expect(result.current.state.data).toHaveLength(1);
    await act(async () => result.current?.loadMore());
    await waitFor(() => {
      const current = result.current;
      expect(
        current?.state.status === "loaded" ? current.state.data : [],
      ).toHaveLength(2);
    });
    expect(
      new URL(
        String(fetchMock.mock.calls[1]?.[0]),
        "http://localhost",
      ).searchParams.get("cursor"),
    ).toBe("cursor-2");
  });

  it("keeps payable bill aging and vendor JV history separate and permission-gated", () => {
    const model = buildInsightsModel(
      dashboardSummaryFixture() as unknown as DashboardSummary,
    );
    const payableBills = {
      state: {
        status: "loaded" as const,
        data: [payableRow(310, 17)],
        nextCursor: null,
        loadingMore: false,
      },
      loadMore: vi.fn(),
      retry: vi.fn(),
    };
    const vendorJournalHistory: InsightsVendorJournalHistory = {
      state: {
        status: "loaded",
        data: [
          {
            vendorId: "17",
            vendorName: "Vendor 17",
            vouchers: [
              {
                id: "245",
                reference_no: "JV/26-27/0001",
                description: "VENDOR-INV-118",
                status: "posted",
                party_id: "17",
              },
            ],
          },
        ],
      },
      retry: vi.fn(),
    };
    const { rerender } = render(
      createElement(WorkingCapitalSection, {
        model,
        permissions: ["accounting.report.view", "payment.view"],
        payableBills,
        vendorJournalHistory,
      }),
    );

    const aging = screen.getByRole("region", { name: "Payables aging" });
    expect(within(aging).getByText("PUR-310")).toBeVisible();
    expect(within(aging).getByText("₹ 5,000.00")).toBeVisible();
    expect(
      screen.queryByRole("region", { name: "Vendor journal vouchers" }),
    ).toBeNull();

    rerender(
      createElement(WorkingCapitalSection, {
        model,
        permissions: [
          "accounting.report.view",
          "party.view",
          "accounting.view",
        ],
        payableBills,
        vendorJournalHistory,
      }),
    );
    expect(screen.queryByRole("region", { name: "Payables aging" })).toBeNull();
    const jvs = screen.getByRole("region", {
      name: "Vendor journal vouchers",
    });
    expect(within(jvs).getByText("JV/26-27/0001")).toBeVisible();
    expect(within(jvs).getByText("VENDOR-INV-118")).toBeVisible();
    expect(within(jvs).getByText("posted")).toBeVisible();
    expect(
      within(jvs).getByText(/not linked to individual bills/i),
    ).toBeVisible();
  });
});
