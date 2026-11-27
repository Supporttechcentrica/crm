import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { getDashboardSummary } from "../features/shell/dashboardSummaryDataSource";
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
