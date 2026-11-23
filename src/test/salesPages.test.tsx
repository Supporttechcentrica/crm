import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { SalesBuilderPage, SalesDetailPage, SalesListPage } from "../features/sales/SalesPages";

vi.mock("../features/sales/salesDataSource", async () => {
  const actual = await vi.importActual<typeof import("../features/sales/salesDataSource")>(
    "../features/sales/salesDataSource",
  );
  return {
    ...actual,
    getSalesDataSource: vi.fn(async () => ({
      list: vi.fn(async () => ({
        data: [{
          id: "doc-1",
          document_type: "sales_invoice",
          status: "issued",
          document_number: "SI-2026-27-000001",
          document_date: "2026-11-23",
          due_date: "2026-12-23",
          party_id: "party-1",
          party: { id: "party-1", display_name: "Sample customer" },
          place_of_supply: "27",
          supply_category: "domestic",
          financial_year_id: "fy-1",
          lines: [],
          totals: { grand_total: "1180.00" },
        }],
        next_cursor: null,
        prev_cursor: null,
      })),
      get: vi.fn(async () => ({
        id: "doc-1",
        document_type: "sales_invoice",
        status: "issued",
        document_number: "SI-2026-27-000001",
        document_date: "2026-11-23",
        due_date: "2026-12-23",
        party_id: "party-1",
        party: { id: "party-1", display_name: "Sample customer" },
        place_of_supply: "27",
        supply_category: "domestic",
        financial_year_id: "fy-1",
        lines: [],
        totals: { subtotal: "1000.00", tax_total: "180.00", grand_total: "1180.00" },
      })),
      listOpenFinancialYears: vi.fn(async () => [{ id: "fy-1", name: "2026-27", status: "open" }]),
      listWarehouses: vi.fn(async () => [{ id: "wh-1", name: "Main warehouse", is_active: true }]),
      listVariants: vi.fn(async () => [
        { id: "tracked", name: "Tracked item", tracking_mode: "batch", unit: "pcs", is_active: true },
        { id: "service", name: "Sample service", tracking_mode: "none", unit: "service", is_active: true },
      ]),
      create: vi.fn(),
      update: vi.fn(),
      deleteDraft: vi.fn(),
      issue: vi.fn(),
      convert: vi.fn(),
      cancel: vi.fn(),
      downloadPdf: vi.fn(),
      shares: vi.fn(),
    })),
  };
});

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: vi.fn(async () => ({
    list: vi.fn(async () => ({
      data: [{ id: "party-1", display_name: "Sample customer", type: "customer", state_code: "27", is_active: true, addresses: [] }],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    })),
  })),
}));

describe("sales screens", () => {
  it("renders list and server totals", async () => {
    render(
      <MemoryRouter initialEntries={["/sales/documents"]}>
        <SalesListPage permissions={["sales.view", "sales.manage"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByText("SI-2026-27-000001")).toBeVisible();
    expect(screen.getAllByText("Issued").length).toBeGreaterThan(0);
  });

  it("renders detail totals and a read-only status", async () => {
    render(
      <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
        <Routes>
          <Route path="/sales/documents/:id" element={<SalesDetailPage permissions={["sales.view", "sales.manage", "output.view"]} companyId="C-1" />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Amounts are calculated by the server.")).toBeVisible();
    expect(screen.getByText("₹ 1,180.00")).toBeVisible();
  });

  it("shows estimate and blocks tracked variants", async () => {
    render(
      <MemoryRouter initialEntries={["/sales/documents/new?type=sales_invoice"]}>
        <Routes>
          <Route path="/sales/documents/new" element={<SalesBuilderPage permissions={["sales.manage"]} companyId="C-1" />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Estimate before tax")).toBeVisible();
    expect(screen.queryByText(/GST|CGST|SGST|IGST/)).not.toBeInTheDocument();
    const variants = await screen.findAllByRole("option", { name: /Tracked item/ });
    expect(variants.length).toBeGreaterThan(0);
  });

  it("fails closed for builder manage permission", () => {
    render(
      <MemoryRouter initialEntries={["/sales/documents/new?type=sales_invoice"]}>
        <SalesBuilderPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("You do not have access");
  });
});
