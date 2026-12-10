import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SalesListPage } from "../features/sales/SalesPages";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  partyList: vi.fn(),
}));

vi.mock("../features/sales/salesDataSource", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../features/sales/salesDataSource")>();
  return {
    ...actual,
    getSalesDataSource: async () => ({ list: mocks.list }),
  };
});

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: async () => ({ list: mocks.partyList }),
}));

function CurrentRoute() {
  const location = useLocation();
  return (
    <output aria-label="Current route">{`${location.pathname}${location.search}`}</output>
  );
}

describe("invoice status tabs", () => {
  beforeEach(() => {
    mocks.list.mockResolvedValue({
      data: [
        {
          id: "invoice-1",
          document_type: "sales_invoice",
          status: "issued",
          document_number: "INV-1",
          document_date: "2026-11-20",
          due_date: "2000-01-01",
          party_id: "party-1",
          party: { display_name: "Acme Ltd" },
          lines: [],
          totals: { grand_total: "100.00" },
          paid_amount: "100.00",
          balance: "0.00",
          payment_status: "unpaid",
          due_status: "upcoming",
        },
      ],
      next_cursor: null,
    });
    mocks.partyList.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("uses persisted badges and requests status tabs from the URL", async () => {
    render(
      <MemoryRouter initialEntries={["/invoices"]}>
        <CurrentRoute />
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    const row = within(table).getByRole("row", { name: /INV-1/ });
    expect(within(row).getByText("Unpaid")).toBeVisible();
    expect(within(row).getByText("Upcoming")).toBeVisible();
    expect(within(row).getByText("Issued")).toBeVisible();
    expect(within(row).queryByText(/Overdue ·/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: "Cancelled" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Partially Paid" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices?status=partially_paid",
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ status: "partially_paid" }),
        expect.any(AbortSignal),
      ),
    );

    fireEvent.click(screen.getByRole("tab", { name: "All" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices",
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ status: "all" }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("shows only cancelled invoices on the dedicated page", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          id: "cancelled-1",
          document_type: "sales_invoice",
          status: "cancelled",
          document_number: "INV-CANCELLED",
          document_date: "2026-11-20",
          party_id: "party-1",
          lines: [],
          totals: { grand_total: "100.00" },
        },
        {
          id: "issued-1",
          document_type: "sales_invoice",
          status: "issued",
          document_number: "INV-ISSUED",
          document_date: "2026-11-20",
          party_id: "party-1",
          lines: [],
          totals: { grand_total: "100.00" },
        },
      ],
      next_cursor: null,
    });

    render(
      <MemoryRouter initialEntries={["/invoices?status=cancelled"]}>
        <CurrentRoute />
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    expect(within(table).getByText("INV-CANCELLED")).toBeVisible();
    expect(within(table).queryByText("INV-ISSUED")).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ status: "cancelled" }),
        expect.any(AbortSignal),
      ),
    );
  });
});
