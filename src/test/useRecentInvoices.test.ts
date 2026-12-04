import { describe, expect, it } from "vitest";
import type { SalesDocument } from "../features/sales/salesDataSource";
import { mapRecentInvoice } from "../features/shell/useRecentInvoices";

describe("recent invoice mapping", () => {
  it("uses the sales document totals and balance to derive display values", () => {
    const invoice: SalesDocument = {
      id: "invoice-1",
      document_type: "sales_invoice",
      status: "issued",
      document_date: "2026-11-20",
      due_date: "2026-12-20",
      party_id: "party-1",
      party: { display_name: "Acme Retail" },
      lines: [],
      totals: { grand_total: "1180.00" },
      balance: "680.00",
      payment_mode: "upi",
    };

    expect(mapRecentInvoice(invoice, "2026-11-27")).toEqual({
      id: "invoice-1",
      number: "#invoice-1",
      customer: "Acme Retail",
      createdOn: "2026-11-20",
      amount: "1180.00",
      paid: "500.00",
      paymentMode: "upi",
      status: "partial",
      dueDate: "2026-12-20",
    });
  });
});
