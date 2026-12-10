import { afterEach, describe, expect, it, vi } from "vitest";
import { RealSalesDataSource } from "../features/sales/salesDataSource";
import { mapRecentInvoice } from "../features/shell/useRecentInvoices";
import type { SalesDocument } from "../features/sales/salesDataSource";

describe("persisted invoice statuses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("requests every invoice tab from the invoice endpoint and omits All status", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const source = new RealSalesDataSource();

    for (const status of [
      "paid",
      "partially_paid",
      "unpaid",
      "upcoming",
      "pending",
      "overdue",
      "draft",
      "issued",
      "cancelled",
    ] as const) {
      await source.list("company-1", {
        document_type: "sales_invoice",
        status,
      });
      const [input] = vi.mocked(fetch).mock.calls.at(-1) as [RequestInfo | URL];
      const url = new URL(String(input), "https://finance.test");
      expect(url.pathname).toBe("/api/v1/invoices");
      expect(url.searchParams.get("status")).toBe(status);
    }

    await source.list("company-1", {
      document_type: "sales_invoice",
      status: "all",
    });
    const [input] = vi.mocked(fetch).mock.calls.at(-1) as [RequestInfo | URL];
    expect(
      new URL(String(input), "https://finance.test").searchParams.has("status"),
    ).toBe(false);

    await source.list("company-1", {
      document_type: "all",
      status: "partially_paid",
    });
    const [filteredInput] = vi.mocked(fetch).mock.calls.at(-1) as [
      RequestInfo | URL,
    ];
    const filteredUrl = new URL(String(filteredInput), "https://finance.test");
    expect(filteredUrl.pathname).toBe("/api/v1/invoices");
    expect(filteredUrl.searchParams.get("status")).toBe("partially_paid");
  });

  it("preserves persisted statuses rather than deriving them from amounts or dates", () => {
    const invoice: SalesDocument = {
      id: "invoice-1",
      document_type: "sales_invoice",
      status: "issued",
      document_date: "2026-11-20",
      due_date: "2000-01-01",
      party_id: "party-1",
      lines: [],
      totals: { grand_total: "100.00" },
      paid_amount: "100.00",
      balance: "0.00",
      payment_status: "unpaid",
      due_status: "upcoming",
    };

    expect(mapRecentInvoice(invoice, "2026-11-27")).toMatchObject({
      status: "issued",
      paymentStatus: "unpaid",
      dueStatus: "upcoming",
    });
  });
});
