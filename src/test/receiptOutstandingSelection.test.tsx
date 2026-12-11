import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listParties: vi.fn(),
  getParty: vi.fn(),
  paymentMethods: vi.fn(),
  depositAccounts: vi.fn(),
  outstandingInvoices: vi.fn(),
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: async () => ({
    list: (...args: unknown[]) => mocks.listParties(...args),
    get: (...args: unknown[]) => mocks.getParty(...args),
  }),
}));

vi.mock("../features/admin/financialYearsDataSource", () => ({
  getFinancialYearsDataSource: async () => ({
    list: vi.fn().mockResolvedValue([
      {
        id: "year-1",
        name: "2026-27",
        start_date: "2020-04-01",
        end_date: "2030-03-31",
        status: "open",
        is_current: true,
      },
    ]),
  }),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: async () => ({
    paymentMethods: (...args: unknown[]) => mocks.paymentMethods(...args),
    depositAccounts: (...args: unknown[]) => mocks.depositAccounts(...args),
    outstandingInvoices: (...args: unknown[]) =>
      mocks.outstandingInvoices(...args),
  }),
}));

import { ReceiptFormPage } from "../features/payments/ReceiptsPages";

const customer = {
  id: "customer-1",
  type: "customer" as const,
  display_name: "Acme Retail",
  is_active: true,
  addresses: [],
};

const invoices = [
  {
    id: "invoice-1",
    document_number: "INV-001",
    document_date: "2026-11-23",
    due_date: "2026-12-23",
    grand_total: "50000.00",
    balance: "50000.00",
  },
  {
    id: "invoice-2",
    document_number: "INV-002",
    document_date: "2026-11-25",
    due_date: "2026-12-25",
    grand_total: "37500.00",
    balance: "37500.00",
  },
  {
    id: "invoice-3",
    document_number: "INV-003",
    document_date: "2026-11-29",
    due_date: "2026-12-29",
    grand_total: "30000.00",
    balance: "30000.00",
  },
];

beforeEach(() => {
  mocks.listParties.mockImplementation(
    async (_companyId: string, params: { type: string }) => ({
      data: params.type === "customer" ? [customer] : [],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    }),
  );
  mocks.getParty.mockResolvedValue(customer);
  mocks.paymentMethods.mockResolvedValue([
    {
      value: "bank_transfer",
      label: "Bank transfer",
      is_active: true,
      deposit_account_id: 10,
    },
  ]);
  mocks.depositAccounts.mockResolvedValue([
    {
      id: 10,
      name: "Operating Bank",
      type: "asset",
      is_active: true,
      is_group: false,
      is_payment_account: true,
    },
  ]);
  mocks.outstandingInvoices.mockResolvedValue({
    data: invoices,
    next_cursor: null,
    prev_cursor: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

function renderReceiptForm() {
  render(
    <MemoryRouter initialEntries={["/money/receipts/new"]}>
      <ReceiptFormPage
        companyId="company-1"
        permissions={["payment.manage", "accounting.view"]}
      />
    </MemoryRouter>,
  );
}

describe("receipt outstanding invoice selection", () => {
  it("excludes draft and zero-balance invoices from receipt allocations", async () => {
    mocks.outstandingInvoices.mockResolvedValueOnce({
      data: [
        {
          id: "draft-invoice",
          document_number: "INV-DRAFT",
          status: "draft",
          grand_total: "500.00",
          balance: "500.00",
        },
        {
          id: "settled-invoice",
          document_number: "INV-SETTLED",
          status: "issued",
          grand_total: "500.00",
          balance: "0.00",
        },
        {
          id: "issued-invoice",
          document_number: "INV-ISSUED",
          status: "issued",
          grand_total: "500.00",
          balance: "250.00",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Acme Retail" }));

    expect(
      await screen.findByRole("checkbox", {
        name: "Select invoice INV-ISSUED",
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole("checkbox", { name: "Select invoice INV-DRAFT" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "Select invoice INV-SETTLED" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 open")).toBeVisible();
  });

  it("shows outstanding totals and recalculates the full-balance sum for selected invoices", async () => {
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Acme Retail" }));

    expect(await screen.findByText("3 open")).toBeVisible();
    expect(screen.getByText("Invoices Selected")).toBeVisible();
    expect(
      screen.getByLabelText("3 open, ₹ 1,17,500.00 outstanding"),
    ).toBeVisible();
    expect(mocks.outstandingInvoices).toHaveBeenCalledWith(
      "company-1",
      "customer-1",
      expect.any(AbortSignal),
    );

    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select invoice INV-001" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select invoice INV-002" }),
    );
    expect(screen.getByLabelText("Total Received")).toHaveValue(87500);

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select all invoices" }),
    );
    expect(screen.getByLabelText("Total Received")).toHaveValue(117500);

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select invoice INV-003" }),
    );
    expect(screen.getByLabelText("Total Received")).toHaveValue(87500);
    expect(screen.getByRole("button", { name: "Save Payment" })).toBeDisabled();

    fireEvent.change(
      screen.getByPlaceholderText("Transaction, UTR or cheque number"),
      {
        target: { value: "UTR-001" },
      },
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save Payment" }),
      ).toBeEnabled(),
    );
  });

  it("allows entering a payment total", async () => {
    renderReceiptForm();

    const total = screen.getByLabelText("Total Received");
    expect(total).not.toHaveAttribute("readonly");
    expect(total).toHaveAttribute("type", "number");
  });

  it("shows selected invoice numbers in the payment confirmation", async () => {
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Acme Retail" }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select invoice INV-001" }),
    );
    fireEvent.change(
      screen.getByPlaceholderText("Transaction, UTR or cheque number"),
      { target: { value: "UTR-001" } },
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Save Payment" }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: "Confirm Payment",
    });
    expect(within(dialog).getByText("INV-001")).toBeVisible();
    expect(within(dialog).queryByText("1 invoice")).not.toBeInTheDocument();
  });

  it("distributes a manually entered total in displayed invoice order", async () => {
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Acme Retail" }));
    await screen.findByRole("checkbox", { name: "Select invoice INV-001" });

    const total = screen.getByLabelText("Total Received");
    fireEvent.change(total, { target: { value: "60000.127" } });

    expect(
      screen.getByRole("checkbox", { name: "Select invoice INV-001" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Select invoice INV-002" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Select invoice INV-003" }),
    ).not.toBeChecked();
    expect(
      screen.getByLabelText("Amount to pay for invoice INV-001"),
    ).toHaveValue(50000);
    expect(
      screen.getByLabelText("Amount to pay for invoice INV-002"),
    ).toHaveValue(10000.13);
    expect(total).toHaveValue(60000.127);

    fireEvent.blur(total);
    expect(total).toHaveValue(60000.13);

    fireEvent.change(
      screen.getByPlaceholderText("Transaction, UTR or cheque number"),
      { target: { value: "UTR-002" } },
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save Payment" }),
      ).toBeEnabled(),
    );

    fireEvent.change(total, { target: { value: "117500.01" } });
    expect(
      screen.getByText("Cannot exceed outstanding total of ₹ 1,17,500.00."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Payment" })).toBeDisabled();
  });

  it("supports partial invoice amounts and rejects amounts above the balance", async () => {
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Acme Retail" }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select invoice INV-001" }),
    );

    const amount = screen.getByLabelText("Amount to pay for invoice INV-001");
    fireEvent.change(amount, { target: { value: "20000" } });

    expect(screen.getByLabelText("Total Received")).toHaveValue(20000);
    expect(screen.getByText("Partial")).toBeVisible();
    expect(screen.getByText("Remaining ₹ 30,000.00")).toBeVisible();

    fireEvent.change(amount, { target: { value: "50000.01" } });
    expect(
      screen.getByText("Cannot exceed balance of ₹ 50,000.00."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Payment" })).toBeDisabled();
  });
});
