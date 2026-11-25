import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinancialYearsPage } from "../features/admin/FinancialYearsPage";
import { getFinancialYearsDataSource } from "../features/admin/financialYearsDataSource";

type FetchCall = [RequestInfo | URL, RequestInit | undefined];

function jsonResponse(status: number, value: unknown) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  sessionStorage.setItem("finance-crm:token", "test-token");
  vi.stubEnv("DEV", false);
  vi.stubEnv("VITE_USE_MOCK_API", "false");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

describe("financial year management", () => {
  it("creates an open year and reloads the company year list", async () => {
    const createdYear = {
      id: "fy-1",
      name: "2026-27",
      start_date: "2026-04-01",
      end_date: "2027-03-31",
      status: "open",
      is_current: true,
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, { data: [] }))
      .mockResolvedValueOnce(jsonResponse(201, { data: createdYear }))
      .mockResolvedValueOnce(jsonResponse(200, { data: [createdYear] }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <FinancialYearsPage
          permissions={["financial_year.view", "financial_year.manage"]}
          companyId="company-1"
        />
      </MemoryRouter>,
    );

    await screen.findByText("No financial years have been created.");
    await user.type(screen.getByLabelText("Name"), "2026-27");
    await user.type(screen.getByLabelText("Start date"), "2026-04-01");
    await user.type(screen.getByLabelText("End date"), "2027-03-31");
    await user.click(screen.getByLabelText("Set as current financial year"));
    await user.click(
      screen.getByRole("button", { name: "Create financial year" }),
    );

    expect(
      await screen.findByText("Financial year 2026-27 created."),
    ).toBeVisible();
    expect(await screen.findByRole("cell", { name: "2026-27" })).toBeVisible();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    const [, request] = fetchMock.mock.calls[1] as FetchCall;
    expect(String(fetchMock.mock.calls[1][0])).toBe("/api/v1/financial-years");
    expect(new Headers(request?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(request?.headers).get("X-Company-ID")).toBe("company-1");
    expect(JSON.parse(String(request?.body))).toEqual({
      name: "2026-27",
      start_date: "2026-04-01",
      end_date: "2027-03-31",
      status: "open",
      is_current: true,
    });
  });

  it("does not render creation controls without manage permission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { data: [] })),
    );

    render(
      <MemoryRouter>
        <FinancialYearsPage
          permissions={["financial_year.view"]}
          companyId="company-1"
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("No financial years have been created."),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Create financial year" }),
    ).not.toBeInTheDocument();
  });

  it("shares development mock years with the sales selector", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    const source = await getFinancialYearsDataSource();
    const created = await source.create("company-1", {
      name: "2027-28",
      start_date: "2027-04-01",
      end_date: "2028-03-31",
      status: "open",
      is_current: false,
    });
    const { MockSalesDataSource } =
      await import("../features/sales/salesMockDataSource");
    const years = await new MockSalesDataSource().listOpenFinancialYears();

    expect(years.map((year) => year.id)).toContain(created.id);
  });
});
