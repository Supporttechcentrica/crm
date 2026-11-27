import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../features/shell/DashboardPage";
import { dashboardSummaryFixture } from "./fixtures/dashboardSummary";

describe("dashboard page", () => {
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

  it("uses the original dashboard hierarchy with live metrics and feed states", async () => {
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
      await screen.findByText(
        "CGST ₹ 45.00 · SGST ₹ 45.00 · IGST ₹ 0.00 · Cess ₹ 0.00",
      ),
    ).toBeVisible();
    expect(
      container.querySelectorAll(".workspace-grid .stat-card"),
    ).toHaveLength(6);
    expect(container.querySelector(".dashboard-layout")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cash flow" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Needs attention" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Recent activity" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Receivables ageing" }),
    ).toBeVisible();
    expect(screen.getAllByText("₹ 90.00")).toHaveLength(2);
    expect(
      screen.getAllByText("This data is not available from the backend yet.")
        .length,
    ).toBeGreaterThan(1);
    expect(screen.queryByText(/Sample Customer/)).not.toBeInTheDocument();
  });
});
