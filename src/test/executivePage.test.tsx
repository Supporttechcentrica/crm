import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DashboardStateControl } from "../features/shell/DashboardPage";
import { DashboardPreviewContext } from "../features/shell/DashboardPreviewContext";
import type { DashboardState } from "../features/shell/DashboardPreviewContext";
import { ExecutiveDashboardPage } from "../features/prototypes/ExecutivePage";
import { getExecutivePeriodData } from "../features/prototypes/executiveModel";
import { formatIndianRupees } from "../shared/lib/money";

function ExecutiveHarness() {
  const [state, setState] = useState<DashboardState>("ready");
  return (
    <MemoryRouter>
      <DashboardPreviewContext.Provider value={{ state, setState }}>
        <DashboardStateControl state={state} onChange={setState} />
        <ExecutiveDashboardPage />
      </DashboardPreviewContext.Provider>
    </MemoryRouter>
  );
}

describe("executive dashboard", () => {
  it("updates KPI totals when the reporting period changes", () => {
    render(<ExecutiveHarness />);
    const billedSales = () =>
      screen.getByRole("link", { name: /^Billed sales / });
    const monthValue = billedSales().getAttribute("aria-label");

    fireEvent.click(screen.getByRole("button", { name: "This quarter" }));
    expect(billedSales().getAttribute("aria-label")).not.toBe(monthValue);
    fireEvent.click(screen.getByRole("button", { name: "FY 2026-27" }));
    expect(billedSales().getAttribute("aria-label")).not.toBe(monthValue);
  });

  it("exposes each KPI exact amount in its tooltip and accessible name", () => {
    render(<ExecutiveHarness />);
    const billedSales = screen.getByRole("link", { name: /^Billed sales / });
    const exactAmount = billedSales
      .querySelector("strong")
      ?.getAttribute("title");

    expect(exactAmount).toMatch(/^Exact amount: ₹ /);
    expect(billedSales.getAttribute("aria-label")).toContain(
      exactAmount?.replace("Exact amount: ", ""),
    );
  });

  it("shows sorted top customers and the compliance checklist with unconfirmed dates", () => {
    render(<ExecutiveHarness />);
    const customerList = screen.getByRole("list");
    const rows = within(customerList).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent("Sample Customer B");

    expect(
      screen.getByRole("heading", { name: "GST compliance checklist" }),
    ).toBeVisible();
    expect(
      screen.getAllByText(/Due date: \[TBC: CA to confirm\]/).length,
    ).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/GSTR-3B values are estimates/)).toBeVisible();
  });

  it("provides an exact table alternative for the selected chart period", () => {
    render(<ExecutiveHarness />);
    fireEvent.click(screen.getByText("View as table"));
    const table = screen.getByRole("table", {
      name: "Exact billed sales and collections for the selected period",
    });
    const month = getExecutivePeriodData("month");
    expect(
      within(table).getByText(formatIndianRupees(month.billedSales)),
    ).toBeVisible();
    expect(
      within(table).getByText(formatIndianRupees(month.collections)),
    ).toBeVisible();
  });

  it("makes loading, empty, and error states reachable with retry", () => {
    render(<ExecutiveHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Loading" }));
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Empty" }));
    expect(screen.getAllByText("No sample data for this period.")).toHaveLength(
      4,
    );

    fireEvent.click(screen.getByRole("button", { name: "Error" }));
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    expect(screen.getByRole("link", { name: /^Billed sales / })).toBeVisible();
  });
});
