import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RealPaymentDataSource,
  type ReceiptCreateInput,
} from "../features/payments/paymentDataSource";

function response(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn<
    (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  >(async () => responses.shift()!);
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.setItem("finance-crm:token", "session-token");
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("payment invoice selection API contract", () => {
  it("loads issued outstanding customer invoices with company context", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: [
          {
            id: 101,
            document_number: "INV-101",
            document_date: "2026-12-01",
            due_date: "2026-12-31",
            grand_total: "120.00",
            balance: "120.00",
          },
        ],
      }),
    );

    const result = await new RealPaymentDataSource().outstandingInvoices(
      "company-12",
      "party-25",
    );

    expect(result.data).toMatchObject([
      {
        id: "101",
        document_number: "INV-101",
        grand_total: "120.00",
        balance: "120.00",
      },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/invoices?party_id=party-25&status=issued&outstanding=1",
    );
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.get("X-Company-ID")).toBe("company-12");
  });

  it("posts selected invoice amounts and required payment fields with an idempotency key", async () => {
    const fetchMock = stubFetch(
      response(201, {
        data: {
          id: 201,
          amount: "120.00",
          allocations: [{ document_id: 101, amount: "120.00" }],
        },
      }),
    );
    const input: ReceiptCreateInput = {
      financial_year_id: "1",
      payment_date: "2026-12-09",
      party_id: "25",
      account_id: 10,
      payment_method: "bank_transfer",
      reference: "UTR123456",
      allocations: [{ document_id: "101", amount: "120.00" }],
    };

    await expect(
      new RealPaymentDataSource().createReceipt(
        "company-12",
        input,
        "receipt-key-0001",
      ),
    ).resolves.toMatchObject({ id: "201" });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/payments/receipts");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify(input));
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Idempotency-Key")).toBe("receipt-key-0001");
    expect(input).not.toHaveProperty("amount");
    expect(input.allocations[0]).toHaveProperty("amount", "120.00");
  });
});
