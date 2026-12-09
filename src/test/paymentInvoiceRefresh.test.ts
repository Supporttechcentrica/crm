import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createReceipt: vi.fn(),
  getInvoice: vi.fn(),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: async () => ({
    createReceipt: mocks.createReceipt,
  }),
}));

vi.mock("../features/sales/salesDataSource", async () => {
  const actual = await vi.importActual<
    typeof import("../features/sales/salesDataSource")
  >("../features/sales/salesDataSource");
  return {
    ...actual,
    getSalesDataSource: async () => ({ get: mocks.getInvoice }),
  };
});

import { createReceiptAndRefreshInvoices } from "../features/payments/paymentInvoiceRefresh";
import { salesDocumentUpdatedEventName } from "../features/sales/salesDataSource";

afterEach(() => {
  vi.clearAllMocks();
});

describe("payment invoice refresh", () => {
  it("refetches and publishes every invoice allocated by a successful partial receipt", async () => {
    mocks.createReceipt.mockResolvedValue({ id: "receipt-1" });
    mocks.getInvoice.mockImplementation(
      async (_companyId: string, id: string) => ({
        id,
        document_type: "sales_invoice",
        status: "issued",
        document_date: "2026-11-30",
        party_id: "party-1",
        paid_amount: "25.00",
        balance: "75.00",
      }),
    );
    const updated = vi.fn();
    window.addEventListener(salesDocumentUpdatedEventName, updated);

    try {
      const result = await createReceiptAndRefreshInvoices(
        "company-1",
        {
          financial_year_id: "fy-1",
          payment_date: "2026-11-30",
          party_id: "party-1",
          account_id: 4,
          payment_method: "cash",
          reference: "",
          allocations: [
            { document_id: "invoice-1", amount: "25.00" },
            { document_id: "invoice-2", amount: "25.00" },
          ],
        },
        "receipt-idempotency-key",
      );

      expect(result.payment.id).toBe("receipt-1");
      expect(result.refreshError).toBeUndefined();
      expect(mocks.getInvoice.mock.calls).toEqual([
        ["company-1", "invoice-1"],
        ["company-1", "invoice-2"],
      ]);
      expect(updated).toHaveBeenCalledTimes(2);
      expect(mocks.createReceipt.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.getInvoice.mock.invocationCallOrder[0],
      );
    } finally {
      window.removeEventListener(salesDocumentUpdatedEventName, updated);
    }
  });

  it("does not refetch invoice details when the payment request fails", async () => {
    mocks.createReceipt.mockRejectedValue(new Error("Receipt rejected"));

    await expect(
      createReceiptAndRefreshInvoices(
        "company-1",
        {
          financial_year_id: "fy-1",
          payment_date: "2026-11-30",
          party_id: "party-1",
          account_id: 4,
          payment_method: "cash",
          reference: "",
          allocations: [{ document_id: "invoice-1", amount: "25.00" }],
        },
        "receipt-idempotency-key",
      ),
    ).rejects.toThrow("Receipt rejected");

    expect(mocks.getInvoice).not.toHaveBeenCalled();
  });
});
