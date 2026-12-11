import { createElement } from "react";
import {
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PerformanceSection } from "../features/insights/InsightsSections";
import { buildInsightsModel } from "../features/insights/insightsModel";
import {
  useInsightsTdsTcs,
  type TdsTcsInsightsState,
} from "../features/insights/useInsightsTdsTcs";
import type { TdsTcsInsights } from "../features/insights/insightsTdsTcsDataSource";
import type { DashboardSummary } from "../features/shell/dashboardSummaryDataSource";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

function response(): TdsTcsInsights {
  return {
    period: { from_date: "2026-12-01", to_date: "2026-12-11" },
    currency: "INR",
    data: {
      tds: {
        upfront: { amount: "12500.00", invoice_count: 8 },
        post_issue_adjustments: {
          amount: "2500.00",
          adjustment_count: 2,
          invoice_count: 2,
        },
        total_amount: "14999.99",
      },
      tcs: { amount: "1800.00", invoice_count: 3 },
    },
  };
}

describe("Insights TDS/TCS summary", () => {
  const originalToken = sessionStorage.getItem("finance-crm:token");

  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-token");
  });

  afterEach(() => {
    if (originalToken === null) {
      sessionStorage.removeItem("finance-crm:token");
    } else {
      sessionStorage.setItem("finance-crm:token", originalToken);
    }
    vi.unstubAllGlobals();
  });

  it("requests aggregate data for the selected period with company auth", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ url: String(input), init });
        return new Response(JSON.stringify(response()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useInsightsTdsTcs(
        "company-1",
        "2026-12-01",
        "2026-12-11",
        "generated-1",
        true,
      ),
    );

    await waitFor(() => expect(result.current?.status).toBe("loaded"));
    const state = result.current;
    if (!state || state.status !== "loaded") {
      throw new Error("TDS/TCS insight figures did not finish loading.");
    }

    expect(state.data.data.tds.total_amount).toBe("14999.99");
    expect(requests).toHaveLength(1);
    const request = new URL(requests[0].url, "http://localhost");
    expect(request.pathname).toBe("/api/v1/dashboard/tds-tcs-insights");
    expect(request.searchParams.get("from_date")).toBe("2026-12-01");
    expect(request.searchParams.get("to_date")).toBe("2026-12-11");
    const headers = new Headers(requests[0].init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("X-Company-ID")).toBe("company-1");
  });

  it("renders the API aggregates as small cards without deriving amounts", () => {
    const model = buildInsightsModel(
      dashboardSummaryFixture() as unknown as DashboardSummary,
    );
    const stats: TdsTcsInsightsState = {
      status: "loaded",
      data: response(),
    };

    render(
      createElement(PerformanceSection, {
        model,
        permissions: ["accounting.report.view", "sales.view", "payment.view"],
        tdsTcsStats: stats,
      }),
    );

    const panel = screen.getByRole("region", { name: "TDS and TCS" });
    expect(within(panel).getByText("₹ 14,999.99")).toBeVisible();
    expect(within(panel).getByText("₹ 12,500.00")).toBeVisible();
    expect(within(panel).getByText("₹ 2,500.00")).toBeVisible();
    expect(within(panel).getByText("₹ 1,800.00")).toBeVisible();
    expect(within(panel).getByText("8 invoices")).toBeVisible();
    expect(within(panel).getByText("2 adjustments · 2 invoices")).toBeVisible();
    expect(within(panel).getByText("3")).toBeVisible();
    expect(within(panel).queryByRole("table")).toBeNull();
    expect(within(panel).queryByText("₹ 15,000.00")).toBeNull();
  });

  it("does not render stats without all endpoint permissions", () => {
    const model = buildInsightsModel(
      dashboardSummaryFixture() as unknown as DashboardSummary,
    );

    render(
      createElement(PerformanceSection, {
        model,
        permissions: ["accounting.report.view", "sales.view"],
        tdsTcsStats: { status: "loaded", data: response() },
      }),
    );

    expect(screen.queryByRole("region", { name: "TDS and TCS" })).toBeNull();
  });
});
