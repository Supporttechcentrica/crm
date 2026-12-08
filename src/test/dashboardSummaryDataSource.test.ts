import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  getDashboardSummary,
  getRecentActivity,
} from "../features/shell/dashboardSummaryDataSource";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

describe("dashboard summary data source", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-bearer");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("requests the company-scoped summary with filters and validates its response", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(dashboardSummaryFixture()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getDashboardSummary("company-1", {
      from_date: "2026-11-01",
      to_date: "2026-11-27",
      as_of_date: "2026-11-27",
      include_all_financial_years: true,
    });

    expect(result.meta.currency).toBe("INR");
    const [input, init] = fetchMock.mock.calls[0];
    expect(String(input)).toContain(
      "from_date=2026-11-01&to_date=2026-11-27&as_of_date=2026-11-27&include_all_financial_years=true",
    );
    expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-bearer",
    );
  });

  it("normalizes customer_id from the separated customer table to party_id", async () => {
    const summary = dashboardSummaryFixture();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ...summary,
          metrics: {
            ...summary.metrics,
            top_customers: {
              available: true,
              value: [
                {
                  customer_id: 15,
                  name: "Acme Retail",
                  outstanding_amount: "600.00",
                  rank: 1,
                },
              ],
            },
          },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getDashboardSummary("company-1");

    expect(result.metrics.top_customers).toMatchObject({
      available: true,
      value: [{ party_id: "15" }],
    });
  });

  it("requests and validates live recent activity", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "invoice-88",
              type: "invoice_generated",
              title: "Invoice generated",
              description: "Invoice INV-2026-0088 generated for Acme Traders",
              occurred_at: "2026-12-04T09:50:00+00:00",
              actor: { id: 12, name: "Priya Sharma" },
              entity: { type: "invoice", id: "88", label: "INV-2026-0088" },
              related_entity: {
                type: "customer",
                id: "38",
                label: "Acme Traders",
              },
              amount: { value: "25000.00", currency: "INR" },
            },
          ],
          meta: { limit: 10, generated_at: "2026-12-04T10:00:00+00:00" },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getRecentActivity("company-1", 10);

    expect(result.data[0]?.type).toBe("invoice_generated");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/api/v1/dashboard/recent-activity?limit=10",
    );
    expect(
      new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("X-Company-ID"),
    ).toBe("company-1");
  });

  it("reports invalid response paths without exposing response values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    await expect(getDashboardSummary("company-1")).rejects.toMatchObject({
      status: 502,
      kind: "contract",
      message: expect.stringContaining("metrics"),
    } satisfies Partial<ApiError>);
  });

  it("rejects summary data belonging to another company", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(dashboardSummaryFixture("company-2")), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    await expect(getDashboardSummary("company-1")).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    } satisfies Partial<ApiError>);
  });
});
