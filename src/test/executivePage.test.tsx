import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExecutiveDashboardPage } from "../features/prototypes/ExecutivePage";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

const permissions = [
  "accounting.report.view",
  "sales.view",
  "payment.view",
  "purchase.view",
  "compliance.view",
  "party.view",
  "approval.view",
] as const;

describe("Insights page", () => {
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

  function renderInsights(
    overrides: Partial<{
      companyId: string;
      pagePermissions: (typeof permissions)[number][];
      permissionsAvailable: boolean;
    }> = {},
  ) {
    return render(
      <MemoryRouter>
        <ExecutiveDashboardPage
          companyId={overrides.companyId ?? "company-1"}
          companyName="Acme Retail"
          permissions={overrides.pagePermissions ?? [...permissions]}
          permissionsAvailable={overrides.permissionsAvailable ?? true}
        />
      </MemoryRouter>,
    );
  }

  it("renders supported analysis with explicit period and balance context", async () => {
    const { container } = renderInsights();

    expect(await screen.findByText("Acme Retail")).toBeVisible();
    expect(container.querySelector(".ins-presets")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Performance" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Billed sales and collections" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Working capital quality" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Controls and obligations" }),
    ).toBeVisible();
    expect(container.querySelector(".ins-trend-svg")).toHaveAttribute(
      "role",
      "img",
    );

    fireEvent.click(screen.getByText("View as table"));
    const trendTable = screen.getByRole("table", {
      name: "Billed sales and collections by period, in rupees.",
    });
    expect(within(trendTable).getByText("₹ 400.00")).toBeVisible();
    expect(within(trendTable).getByText("₹ 200.00")).toBeVisible();
  });

  it("maps period and custom range selections to supported date filters", async () => {
    renderInsights();
    await screen.findByText("Acme Retail");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "This quarter" }),
      ).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: "This quarter" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-10-01");
      expect(String(input)).toContain("to_date=2026-11-27");
    });

    fireEvent.click(screen.getByRole("button", { name: "Custom range" }));
    fireEvent.change(screen.getByLabelText("From"), {
      target: { value: "2026-11-01" },
    });
    fireEvent.change(screen.getByLabelText("To"), {
      target: { value: "2026-11-15" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply range" }));

    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-11-01");
      expect(String(input)).toContain("to_date=2026-11-15");
      expect(String(input)).toContain("as_of_date=2026-11-15");
      expect(String(input)).toContain("include_all_financial_years=true");
    });
  });

  it("shows unsupported compliance data as unavailable, not fabricated", async () => {
    renderInsights();

    expect(await screen.findByText("Acme Retail")).toBeVisible();
    expect(screen.getByText("Compliance obligations")).toBeVisible();
    expect(
      screen.getAllByText(/This data is not available from the backend yet/),
    ).not.toHaveLength(0);
    expect(screen.queryByText(/Filed \(sample\)/)).not.toBeInTheDocument();
  });

  it("does not make the report request without its route permission", () => {
    renderInsights({ pagePermissions: ["sales.view"] });
    expect(screen.getByText(/accounting\.report\.view/)).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reloads when the selected company changes", async () => {
    const { rerender } = renderInsights();
    await screen.findByText("Acme Retail");

    rerender(
      <MemoryRouter>
        <ExecutiveDashboardPage
          companyId="company-2"
          companyName="Acme Retail"
          permissions={[...permissions]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      expect(
        new Headers(calls[calls.length - 1][1]?.headers).get("X-Company-ID"),
      ).toBe("company-2");
    });
  });
});
