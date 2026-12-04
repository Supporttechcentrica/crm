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

describe("executive dashboard", () => {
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

  function renderExecutive(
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
          permissions={overrides.pagePermissions ?? [...permissions]}
          permissionsAvailable={overrides.permissionsAvailable ?? true}
        />
      </MemoryRouter>,
    );
  }

  it("restores the executive layout while rendering live API values", async () => {
    const { container } = renderExecutive();

    expect(await screen.findByText("Acme Retail")).toBeVisible();
    expect(container.querySelector(".executive-kpi-grid")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Executive reporting period" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Financial Flow" }),
    ).toBeVisible();
    expect(
      screen.getByRole("group", {
        name: "Billed sales and collections over time",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Top customers by outstanding" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Compliance overview" }),
    ).toBeVisible();
    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Billed sales/ })).toBeVisible();

    fireEvent.click(screen.getByText("View exact values"));
    const trendValues = screen.getByRole("region", {
      name: "Financial flow values",
    });
    expect(within(trendValues).getByText("₹ 400.00")).toBeVisible();
    expect(within(trendValues).getByText("₹ 200.00")).toBeVisible();
    expect(screen.queryByText(/Sample Customer/)).not.toBeInTheDocument();
  });

  it("maps executive period selections to supported date filters", async () => {
    renderExecutive();
    await screen.findByText("Acme Retail");

    fireEvent.click(screen.getByRole("button", { name: "This quarter" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-10-01");
      expect(String(input)).toContain("to_date=2026-11-27");
    });

    fireEvent.click(screen.getByRole("button", { name: "Financial year" }));
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const [input, init] = calls[calls.length - 1];
      expect(String(input)).toContain("from_date=2026-04-01");
      expect(String(input)).toContain("financial_year_id=fy-2026");
      expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    });
  });

  it("shows unsupported compliance data as unavailable, not fabricated", async () => {
    renderExecutive();

    expect(await screen.findByText("Acme Retail")).toBeVisible();
    expect(
      screen.getByText(/This data is not available from the backend yet/),
    ).toBeVisible();
    expect(screen.queryByText(/Sample Customer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Filed \(sample\)/)).not.toBeInTheDocument();
  });

  it("does not make the report request without its route permission", () => {
    renderExecutive({ pagePermissions: ["sales.view"] });
    expect(screen.getByText(/accounting\.report\.view/)).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reloads when the selected company changes", async () => {
    const { rerender } = renderExecutive();
    await screen.findByText("Acme Retail");

    rerender(
      <MemoryRouter>
        <ExecutiveDashboardPage
          companyId="company-2"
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
    expect(screen.getByText("Acme Retail")).toBeVisible();
  });
});
