import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPayment: vi.fn(),
  listPayments: vi.fn(),
  getInvoice: vi.fn(),
  getParty: vi.fn(),
  getCompanyProfile: vi.fn(),
  getSellerSettings: vi.fn(),
  buildReceiptPdfHtml: vi.fn(),
  printHtmlDocument: vi.fn(),
  generatePdfBlob: vi.fn(),
  downloadGeneratedPdf: vi.fn(),
  uploadGeneratedPdf: vi.fn(),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: async () => ({
    get: (...args: unknown[]) => mocks.getPayment(...args),
    list: (...args: unknown[]) => mocks.listPayments(...args),
  }),
}));

vi.mock("../features/sales/salesDataSource", () => ({
  getSalesDataSource: async () => ({
    get: (...args: unknown[]) => mocks.getInvoice(...args),
  }),
  publishSalesDocumentUpdated: vi.fn(),
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: async () => ({
    get: (...args: unknown[]) => mocks.getParty(...args),
  }),
}));

vi.mock("../features/admin/companySettingsDataSource", () => ({
  getCompanySettingsDataSource: () => ({
    getProfile: (...args: unknown[]) => mocks.getCompanyProfile(...args),
    getSellerSettings: (...args: unknown[]) => mocks.getSellerSettings(...args),
  }),
}));

vi.mock("../features/sales/frontendPdf", () => ({
  pdfFilename: (value: unknown, fallback: string) =>
    `${typeof value === "string" && value.trim() ? value.trim() : fallback}.pdf`,
  buildReceiptPdfHtml: (...args: unknown[]) =>
    mocks.buildReceiptPdfHtml(...args),
  generateFrontendPdfBlob: (...args: unknown[]) =>
    mocks.generatePdfBlob(...args),
  downloadFrontendPdf: (...args: unknown[]) =>
    mocks.downloadGeneratedPdf(...args),
  printHtmlDocument: (...args: unknown[]) => mocks.printHtmlDocument(...args),
}));

vi.mock("../features/sales/pdfUpload", () => ({
  uploadGeneratedPdf: (...args: unknown[]) => mocks.uploadGeneratedPdf(...args),
}));

vi.mock("../features/sales/SavedPdfDocuments", () => ({
  SavedPdfDocuments: () => null,
}));

import {
  ReceiptDetailPage,
  ReceiptsListPage,
} from "../features/payments/ReceiptsPages";

const permissions = ["payment.manage", "output.view"] as const;

function receipt(overrides: Record<string, unknown> = {}) {
  return {
    id: "receipt-1",
    number: "RC-001",
    direction: "receipt",
    payment_date: "2026-12-01",
    party_id: "customer-1",
    amount: "18000.00",
    allocated_amount: "18000.00",
    unallocated_amount: "0.00",
    status: "posted",
    allocations: [
      {
        id: "allocation-1",
        document_id: "invoice-1",
        amount: "18000.00",
      },
    ],
    ...overrides,
  };
}

function renderReceipt() {
  render(
    <MemoryRouter initialEntries={["/money/receipts/receipt-1"]}>
      <Routes>
        <Route
          path="/money/receipts/:id"
          element={
            <ReceiptDetailPage
              companyId="company-1"
              permissions={[...permissions]}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function renderReceiptList() {
  render(
    <MemoryRouter>
      <ReceiptsListPage companyId="company-1" permissions={[...permissions]} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.getPayment.mockReset();
  mocks.listPayments.mockReset();
  mocks.getInvoice.mockReset();
  mocks.getParty.mockReset();
  mocks.getCompanyProfile.mockReset();
  mocks.getSellerSettings.mockReset();
  mocks.buildReceiptPdfHtml.mockReset();
  mocks.printHtmlDocument.mockReset();
  mocks.generatePdfBlob.mockReset();
  mocks.downloadGeneratedPdf.mockReset();
  mocks.uploadGeneratedPdf.mockReset();
  mocks.getPayment.mockResolvedValue(receipt());
  mocks.listPayments.mockResolvedValue({ data: [receipt()] });
  mocks.getParty.mockResolvedValue({
    id: "customer-1",
    type: "customer",
    display_name: "Example Customer",
    legal_name: "Example Customer LLP",
    gstin: "22ABCDE1234F1Z5",
    email: "customer@example.test",
    phone: "+91 98765 43210",
    state_code: "MH",
    is_active: true,
    addresses: [
      {
        type: "billing",
        address_line1: "12 Billing Street",
        city: "Mumbai",
        state_code: "MH",
        postal_code: "400001",
        country: "India",
      },
    ],
  });
  mocks.getInvoice.mockResolvedValue({
    id: "invoice-1",
    document_type: "sales_invoice",
    status: "issued",
    document_date: "2026-11-30",
    party_id: "customer-1",
    paid_amount: "18000.00",
    balance: "0.00",
    totals: { grand_total: "18000.00" },
  });
  mocks.getCompanyProfile.mockResolvedValue({ legal_name: "Example Company" });
  mocks.getSellerSettings.mockResolvedValue({});
  mocks.buildReceiptPdfHtml.mockReturnValue("<html></html>");
  mocks.printHtmlDocument.mockResolvedValue(undefined);
  mocks.generatePdfBlob.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  mocks.uploadGeneratedPdf.mockResolvedValue({
    id: "saved-1",
    emailSent: false,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("receipt detail invoice allocations", () => {
  it("prefixes references in the receipt list with TXN", async () => {
    mocks.listPayments.mockResolvedValue({
      data: [
        receipt({
          reference: "UTR-123456",
          payment_method: "bank_transfer",
        }),
      ],
    });
    renderReceiptList();

    expect(await screen.findByText("TXN: UTR-123456")).toBeVisible();
    const methods = await screen.findAllByText("Net Banking", {
      selector: ".receipt-method",
    });
    expect(methods.length).toBeGreaterThan(0);
    methods.forEach((method) =>
      expect(method).toHaveAttribute("data-method", "bank_transfer"),
    );
  });

  it("prefixes references in receipt details with TXN", async () => {
    mocks.getPayment.mockResolvedValue(receipt({ reference: "UTR-123456" }));
    renderReceipt();

    expect(await screen.findByText("TXN: UTR-123456")).toBeVisible();
  });

  it("shows issued instead of posted in payment records", async () => {
    renderReceiptList();

    expect(
      await screen.findByText("Issued", { selector: ".receipt-status" }),
    ).toBeVisible();
    expect(
      screen.queryByText("posted", { selector: ".receipt-status" }),
    ).not.toBeInTheDocument();
  });

  it("allows receipt list columns to be hidden without changing row data", async () => {
    renderReceiptList();
    await screen.findByRole("columnheader", { name: "Method" });

    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Method" }));

    expect(
      screen.queryByRole("columnheader", { name: "Method" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Payment Number" }),
    ).toBeVisible();
    expect(screen.getByText("RC-001")).toBeVisible();
  });

  it("does not render a separate issued journal card", async () => {
    mocks.getPayment.mockResolvedValue(
      receipt({
        journal: {
          id: "journal-1",
          number: "JV-2026-27-000001",
          status: "posted",
        },
      }),
    );
    renderReceipt();

    expect(await screen.findByText("RC-001")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Issued journal" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("JV-2026-27-000001")).not.toBeInTheDocument();
  });

  it("links allocated invoices and shows their current totals and balance", async () => {
    mocks.getPayment.mockResolvedValue(
      receipt({
        allocations: [
          {
            id: "allocation-1",
            invoice_id: "invoice-1",
            invoice_number: "INV-001",
            amount: "18000.00",
          },
        ],
      }),
    );
    renderReceipt();

    const invoiceLink = await screen.findByRole("link", { name: "INV-001" });
    expect(invoiceLink).toHaveAttribute("href", "/invoices/invoice-1");
    await screen.findByText("Paid");

    const row = screen.getByRole("row", { name: /INV-001/ });
    expect(within(row).getAllByText("₹ 18,000.00")).toHaveLength(3);
    expect(within(row).getByText("Paid")).toBeInTheDocument();
    expect(within(row).getByText("₹ 0.00")).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Payment summary" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Amount received")).toBeInTheDocument();
    expect(screen.getByText("Allocated")).toBeInTheDocument();
    expect(screen.getByText("Advance")).toBeInTheDocument();
    expect(mocks.getInvoice).toHaveBeenCalledWith(
      "company-1",
      "invoice-1",
      expect.any(AbortSignal),
    );
  });

  it("shows an explicit unavailable state when the allocation has no invoice ID", async () => {
    mocks.getPayment.mockResolvedValue(
      receipt({
        allocations: [{ id: "allocation-1", amount: "18000.00" }],
      }),
    );
    renderReceipt();

    expect(
      await screen.findByText("Invoice reference unavailable"),
    ).toBeVisible();
    expect(screen.getByText(/Invoice ID was not returned/)).toBeVisible();
    expect(mocks.getInvoice).not.toHaveBeenCalled();
  });

  it("reports invoice lookup failures and does not invent a balance", async () => {
    mocks.getPayment.mockResolvedValue(
      receipt({
        allocations: [
          {
            id: "allocation-1",
            invoice_id: "invoice-1",
            invoice_number: "INV-001",
            amount: "18000.00",
          },
        ],
      }),
    );
    mocks.getInvoice.mockRejectedValue(
      new Error("Invoice service unavailable"),
    );
    renderReceipt();

    expect(
      await screen.findByText(
        "Current invoice details could not be loaded: Invoice service unavailable",
      ),
    ).toBeVisible();
    const row = screen.getByRole("row", { name: /INV-001/ });
    expect(within(row).getByRole("link", { name: "INV-001" })).toHaveAttribute(
      "href",
      "/invoices/invoice-1",
    );
    expect(within(row).getAllByText("Unavailable")).toHaveLength(4);
  });

  it("distinguishes an unallocated advance from missing invoice references", async () => {
    mocks.getPayment.mockResolvedValue(
      receipt({
        allocated_amount: "0.00",
        unallocated_amount: "18000.00",
        allocations: [],
      }),
    );
    renderReceipt();

    expect(await screen.findByText(/No invoice is linked/)).toBeVisible();
    expect(
      screen.getByText(/₹ 18,000.00 remains as customer advance/),
    ).toBeVisible();
    expect(
      screen.queryByText(/no invoice references were returned/i),
    ).not.toBeInTheDocument();
  });

  it("warns when the receipt reports allocations but provides no invoice rows", async () => {
    mocks.getPayment.mockResolvedValue(receipt({ allocations: [] }));
    renderReceipt();

    expect(
      await screen.findByText(/no invoice references were returned/i),
    ).toBeVisible();
    expect(screen.getByText(/cannot be verified/i)).toBeVisible();
  });

  it("previews and downloads a printable receipt PDF", async () => {
    const openWindow = vi.spyOn(window, "open");
    renderReceipt();

    fireEvent.click(
      await screen.findByRole("button", { name: "Preview Receipt" }),
    );
    await waitFor(() =>
      expect(mocks.buildReceiptPdfHtml).toHaveBeenCalledWith(
        {
          payment: expect.objectContaining({
            id: "receipt-1",
            party: expect.objectContaining({
              legal_name: "Example Customer LLP",
              email: "customer@example.test",
            }),
            allocated_amount: "18000.00",
            unallocated_amount: "0.00",
          }),
        },
        expect.objectContaining({ legal_name: "Example Company" }),
        "company-1",
      ),
    );
    expect(mocks.printHtmlDocument).toHaveBeenCalledWith("<html></html>");

    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(mocks.uploadGeneratedPdf).toHaveBeenCalled());
    expect(mocks.generatePdfBlob).toHaveBeenCalledWith("<html></html>");
    expect(mocks.downloadGeneratedPdf).not.toHaveBeenCalled();
    expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
      "company-1",
      expect.any(Blob),
      "RC-001.pdf",
      "receipt",
      "receipt-1",
    );
    expect(
      await screen.findByText(
        "PDF uploaded; no email was sent because no recipient is available",
      ),
    ).toBeVisible();
    expect(mocks.printHtmlDocument).toHaveBeenCalledTimes(2);
    expect(openWindow).not.toHaveBeenCalled();
  });
});
