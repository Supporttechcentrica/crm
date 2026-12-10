import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Party } from "../features/masters/types";

const mocks = vi.hoisted(() => ({
  listParties: vi.fn(),
  getParty: vi.fn(),
  listPaymentMethods: vi.fn(),
  listDepositAccounts: vi.fn(),
  listPayments: vi.fn(),
  outstanding: vi.fn(),
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: async () => ({
    list: (...args: unknown[]) => mocks.listParties(...args),
    get: (...args: unknown[]) => mocks.getParty(...args),
  }),
}));

vi.mock("../features/admin/financialYearsDataSource", () => ({
  getFinancialYearsDataSource: async () => ({
    list: vi.fn().mockResolvedValue([]),
  }),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: async () => ({
    list: (...args: unknown[]) => mocks.listPayments(...args),
    paymentMethods: (...args: unknown[]) => mocks.listPaymentMethods(...args),
    depositAccounts: (...args: unknown[]) => mocks.listDepositAccounts(...args),
    outstanding: (...args: unknown[]) => mocks.outstanding(...args),
  }),
}));

import {
  ReceiptsListPage,
  ReceiptFormPage,
} from "../features/payments/ReceiptsPages";

const customers = {
  id: "customer-1",
  type: "customer" as const,
  display_name: "Acme Retail",
  is_active: true,
  addresses: [],
};
const combinedParty = {
  id: "customer-vendor-1",
  type: "both" as const,
  display_name: "Northwind Trading",
  is_active: true,
  addresses: [],
};

function listResult(data: Party[], page: number, lastPage: number) {
  return {
    data,
    current_page: page,
    last_page: lastPage,
    per_page: 100,
    total: 200,
  };
}

function renderReceiptForm(
  permissions: Array<"payment.manage" | "accounting.view"> = ["payment.manage"],
  shellPageHeader = false,
) {
  render(
    <MemoryRouter initialEntries={["/money/receipts/new"]}>
      <ReceiptFormPage
        companyId="company-1"
        permissions={permissions}
        shellPageHeader={shellPageHeader}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.listPayments.mockReset().mockResolvedValue({ data: [] });
  mocks.listParties.mockReset().mockResolvedValue(listResult([], 1, 1));
  mocks.getParty.mockResolvedValue(customers);
  mocks.listPaymentMethods.mockResolvedValue([
    { value: "bank_transfer", label: "Bank transfer", is_active: true },
    {
      value: "custom_wire_method",
      label: "Custom wire method",
      is_active: true,
    },
  ]);
  mocks.listDepositAccounts.mockResolvedValue([]);
  mocks.outstanding.mockResolvedValue({
    data: [],
    next_cursor: null,
    prev_cursor: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("receipt customer picker", () => {
  it("labels the payment page Record Payment", () => {
    renderReceiptForm();

    expect(
      screen.getByRole("heading", { name: "Record Payment", level: 1 }),
    ).toBeVisible();
    expect(
      screen.queryByText("Choose a customer to see what they owe."),
    ).not.toBeInTheDocument();
  });

  describe("receipts list pagination", () => {
    it("pages through the fetched latest payments without changing the API request", async () => {
      mocks.listPayments.mockResolvedValue({
        data: Array.from({ length: 11 }, (_, index) => ({
          id: `payment-${index + 1}`,
          number: `PMT-${index + 1}`,
          payment_date: "2026-02-07",
          party: { display_name: `Customer ${index + 1}` },
          payment_method: "upi",
          reference: "",
          amount: "100.00",
          allocated_amount: "100.00",
          unallocated_amount: "0.00",
          status: "posted",
        })),
      });

      render(
        <MemoryRouter initialEntries={["/money/receipts"]}>
          <ReceiptsListPage companyId="company-1" permissions={[]} />
        </MemoryRouter>,
      );

      expect(await screen.findByText("PMT-1")).toBeVisible();
      expect(screen.queryByText("PMT-11")).not.toBeInTheDocument();
      expect(screen.getByText("Page 1 · 10 Payments")).toBeVisible();

      fireEvent.click(screen.getByRole("button", { name: "Next" }));

      expect(await screen.findByText("PMT-11")).toBeVisible();
      expect(screen.queryByText("PMT-1")).not.toBeInTheDocument();
      expect(mocks.listPayments).toHaveBeenCalledWith(
        "company-1",
        expect.objectContaining({ per_page: "25", direction: "receipt" }),
        expect.any(AbortSignal),
      );
    });
  });

  it("keeps the breadcrumb without repeating the shell page heading", () => {
    renderReceiptForm(["payment.manage"], true);

    expect(
      screen.queryByRole("heading", { name: "Record Payment", level: 1 }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Breadcrumb" }),
    ).toHaveTextContent("Record Payment");
  });

  it("shows customer and customer/vendor records in the dropdown and loads more on demand", async () => {
    mocks.listParties.mockImplementation(
      async (_companyId: string, params: { type: string; page: number }) => {
        const row =
          params.type === "customer"
            ? params.page === 1
              ? customers
              : { ...customers, id: "customer-2", display_name: "Contoso" }
            : params.page === 1
              ? combinedParty
              : {
                  ...combinedParty,
                  id: "customer-vendor-2",
                  display_name: "Woodgrove",
                };
        return listResult([row], params.page, 2);
      },
    );
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    expect(
      await screen.findByRole("option", { name: "Acme Retail" }),
    ).toBeVisible();
    expect(
      screen.getByRole("option", { name: "Northwind Trading" }),
    ).toBeVisible();
    expect(mocks.listParties).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ type: "customer", page: 1 }),
      expect.any(AbortSignal),
    );
    expect(mocks.listParties).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ type: "both", page: 1 }),
      expect.any(AbortSignal),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Load more customers" }),
    );
    expect(
      await screen.findByRole("option", { name: "Contoso" }),
    ).toBeVisible();
    expect(
      await screen.findByRole("option", { name: "Woodgrove" }),
    ).toBeVisible();
    const picker = screen.getByRole("combobox", { name: "Customer" });
    fireEvent.keyDown(picker, { key: "ArrowDown" });
    fireEvent.keyDown(picker, { key: "Enter" });
    await waitFor(() => expect(picker).toHaveValue("Acme Retail"));
  });

  it("allocates oldest invoices and blocks a receipt below the allocated total", async () => {
    mocks.listParties.mockResolvedValue(listResult([customers], 1, 1));
    mocks.outstanding.mockResolvedValue({
      data: [
        {
          document_id: "invoice-1",
          document_number: "SI-2026-27-000001",
          party_id: customers.id,
          document_date: "2026-11-23",
          due_date: "2026-12-23",
          total: "103599.99",
          balance: "103599.99",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderReceiptForm();

    fireEvent.click(
      screen.getByRole("button", { name: "Show customer options" }),
    );
    await screen.findByRole("option", { name: "Acme Retail" });
    const customer = screen.getByRole("combobox", { name: "Customer" });
    fireEvent.keyDown(customer, { key: "ArrowDown" });
    fireEvent.keyDown(customer, { key: "Enter" });
    await waitFor(() => expect(customer).toHaveValue("Acme Retail"));

    await screen.findByText("SI-2026-27-000001");
    fireEvent.change(screen.getByLabelText(/^Amount \(₹\)/), {
      target: { value: "150000.00" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Allocate Oldest First" }),
    );

    expect(screen.getByLabelText("Allocate to SI-2026-27-000001")).toHaveValue(
      "103599.99",
    );
    expect(
      within(
        screen.getByRole("complementary", { name: "Payment summary" }),
      ).getByText("₹ 46,400.01", { exact: true }),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText(/^Amount \(₹\)/), {
      target: { value: "100000.00" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Allocated amount exceeds the payment by ₹ 3,599.99.",
    );
    expect(screen.getByRole("button", { name: "Save Payment" })).toBeDisabled();
  });

  it("searches both customer categories through the company-scoped API", async () => {
    mocks.listParties.mockImplementation(
      async (
        _companyId: string,
        params: { type: string; q?: string; page: number },
      ) =>
        listResult(
          params.q
            ? [
                params.type === "customer"
                  ? {
                      ...customers,
                      id: "search-customer",
                      display_name: "Sea Shop",
                    }
                  : {
                      ...combinedParty,
                      id: "search-combined",
                      display_name: "Sea Trading",
                    },
              ]
            : [],
          params.page,
          1,
        ),
    );
    renderReceiptForm();

    fireEvent.change(screen.getByRole("combobox", { name: "Customer" }), {
      target: { value: "Sea" },
    });

    expect(
      await screen.findByRole("option", { name: "Sea Shop" }),
    ).toBeVisible();
    expect(screen.getByRole("option", { name: "Sea Trading" })).toBeVisible();
    await waitFor(() => {
      expect(mocks.listParties).toHaveBeenCalledWith(
        "company-1",
        expect.objectContaining({
          q: "Sea",
          type: "customer",
          is_active: true,
          per_page: 100,
          page: 1,
        }),
        expect.any(AbortSignal),
      );
      expect(mocks.listParties).toHaveBeenCalledWith(
        "company-1",
        expect.objectContaining({
          q: "Sea",
          type: "both",
          is_active: true,
          per_page: 100,
          page: 1,
        }),
        expect.any(AbortSignal),
      );
    });
  });

  it("uses values from the active payment-method response", async () => {
    renderReceiptForm();

    const select = screen.getByLabelText(/^Payment Method/);
    expect(
      await screen.findByRole("option", { name: "Net Banking" }),
    ).toHaveValue("bank_transfer");
    expect(
      await screen.findByRole("option", { name: "Custom wire method" }),
    ).toBeInTheDocument();
    expect(select).toHaveValue("bank_transfer");

    fireEvent.change(select, { target: { value: "custom_wire_method" } });
    expect(select).toHaveValue("custom_wire_method");
  });

  it("defaults the deposit account when the backend returns exactly one eligible account", async () => {
    mocks.listDepositAccounts.mockResolvedValue([
      {
        id: 51,
        name: "Operating account",
        code: "1010",
        type: "asset",
        is_active: true,
        is_group: false,
        is_payment_account: true,
      },
    ]);
    renderReceiptForm(["payment.manage", "accounting.view"]);

    const select = await screen.findByLabelText(/^Deposit Account/);
    await waitFor(() => expect(select).toHaveValue("51"));
    expect(
      screen.getByRole("option", { name: "Operating account (1010)" }),
    ).toBeInTheDocument();
    expect(mocks.listDepositAccounts).toHaveBeenCalledWith(
      "company-1",
      expect.any(AbortSignal),
    );
  });

  it("keeps multiple deposit accounts selectable without guessing a default", async () => {
    mocks.listDepositAccounts.mockResolvedValue([
      {
        id: 50,
        name: "Cash on hand",
        code: "1000",
        type: "asset",
        is_active: true,
        is_group: false,
        is_payment_account: true,
      },
      {
        id: 51,
        name: "Operating account",
        code: "1010",
        type: "asset",
        is_active: true,
        is_group: false,
        is_payment_account: true,
      },
    ]);
    renderReceiptForm(["payment.manage", "accounting.view"]);

    const select = await screen.findByLabelText(/^Deposit Account/);
    await waitFor(() => expect(select).toHaveValue(""));
    expect(
      screen.getByRole("option", { name: "Cash on hand (1000)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Operating account (1010)" }),
    ).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "51" } });
    expect(select).toHaveValue("51");
  });

  it("uses the payment method's linked account as a suggestion and permits an override", async () => {
    mocks.listDepositAccounts.mockResolvedValue([
      {
        id: 51,
        name: "Operating Bank",
        code: "BANK-01",
        type: "asset",
        is_active: true,
        is_group: false,
        is_payment_account: true,
      },
      {
        id: 52,
        name: "Secondary Bank",
        code: "BANK-02",
        type: "asset",
        is_active: true,
        is_group: false,
        is_payment_account: true,
      },
    ]);
    mocks.listPaymentMethods.mockResolvedValue([
      {
        value: "bank_transfer",
        name: "Bank Transfer",
        is_active: true,
        deposit_account_id: 51,
        deposit_account: {
          id: 51,
          code: "BANK-01",
          name: "Operating Bank",
        },
      },
      {
        value: "custom_wire_method",
        name: "Custom Wire",
        is_active: true,
        deposit_account_id: 52,
        deposit_account: {
          id: 52,
          code: "BANK-02",
          name: "Secondary Bank",
        },
      },
    ]);
    renderReceiptForm(["payment.manage", "accounting.view"]);

    const accountSelect = await screen.findByLabelText(/^Deposit Account/);
    await waitFor(() => expect(accountSelect).toHaveValue("51"));
    fireEvent.change(screen.getByLabelText(/^Payment Method/), {
      target: { value: "custom_wire_method" },
    });
    await waitFor(() => expect(accountSelect).toHaveValue("52"));
    expect(
      screen.getByText(
        "Suggested by the selected payment method. You can change it.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(accountSelect, { target: { value: "51" } });
    expect(accountSelect).toHaveValue("51");
  });
});
