import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppTopbar } from "../features/shell/topbar";

describe("topbar invoice search", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("searches live sales and vendor invoices from the topbar", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const fetchMock = vi.fn<typeof fetch>(
      async (input, _init) => {
      const url = new URL(String(input), window.location.origin);
      if (url.pathname === "/api/v1/invoices") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "sale-1",
                document_number: "INV-2026-001",
                document_date: "2026-10-12",
                status: "issued",
                party: { display_name: "Acme Retail" },
                totals: { grand_total: "1250.00" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.pathname === "/api/v1/purchases/documents") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "purchase-1",
                document_number: "BILL-2026-014",
                document_date: "2026-10-11",
                status: "issued",
                party_name: "Acme Supplies",
                total_amount: "840.00",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <AppTopbar
          trail={[{ label: "Overview" }, { label: "Dashboard" }]}
          companies={[{ id: "company-1", name: "Acme Finance" }]}
          activeCompanyId="company-1"
          onCompanyChange={vi.fn()}
          theme="light"
          onToggleTheme={vi.fn()}
          userName="Finance Admin"
          companyId="company-1"
          canSearchCustomers
          canSearchVendors
        />
      </MemoryRouter>,
    );

    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Search invoice number, customer or vendor",
      }),
      { target: { value: "Acme" } },
    );

    expect(await screen.findByText("INV-2026-001")).toBeVisible();
    expect(screen.getByText("BILL-2026-014")).toBeVisible();
    expect(screen.getByText("Acme Retail")).toBeVisible();
    expect(screen.getByText("Acme Supplies")).toBeVisible();
    expect(screen.getByText("₹ 1,250.00")).toBeVisible();
    await waitFor(() => {
      const salesSearch = fetchMock.mock.calls.find(
        ([input]) =>
          new URL(String(input), window.location.origin).pathname ===
          "/api/v1/invoices",
      );
      const vendorSearch = fetchMock.mock.calls.find(
        ([input]) =>
          new URL(String(input), window.location.origin).pathname ===
          "/api/v1/purchases/documents",
      );
      expect(salesSearch).toBeDefined();
      expect(vendorSearch).toBeDefined();
      expect(String(salesSearch?.[0])).toContain("q=Acme");
      expect(String(vendorSearch?.[0])).toContain(
        "document_type=purchase_invoice",
      );
      expect(new Headers(salesSearch?.[1]?.headers).get("X-Company-ID")).toBe(
        "company-1",
      );
    });
  });
});
