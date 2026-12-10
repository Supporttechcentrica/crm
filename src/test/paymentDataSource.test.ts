import { afterEach, describe, expect, it, vi } from "vitest";
import { RealPaymentDataSource } from "../features/payments/paymentDataSource";

function response(status: number, payload?: unknown) {
  return new Response(payload === undefined ? null : JSON.stringify(payload), {
    status,
    headers:
      payload === undefined ? {} : { "Content-Type": "application/json" },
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

describe("RealPaymentDataSource", () => {
  it("loads party payment history with the required party context", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: [{ id: 21, party_id: 8, direction: "receipt", amount: "50.00" }],
        next_cursor: "next-page",
      }),
    );

    const result = await new RealPaymentDataSource().listPartyPayments(
      "company-12",
      "8",
      "customer",
      "receipt",
    );

    expect(result.data).toMatchObject([
      { id: "21", party_id: "8", direction: "receipt", amount: "50.00" },
    ]);
    expect(result.next_cursor).toBe("next-page");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/payments?direction=receipt&party_id=8&party_type=customer&per_page=100",
    );
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.get("X-Company-ID")).toBe("company-12");
  });

  it("loads active methods and preserves backend-generated values", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: [
          {
            id: 12,
            company_id: 5,
            value: "upi",
            name: "UPI",
            is_active: true,
            deposit_account_id: 51,
            deposit_account: {
              id: 51,
              code: "BANK-01",
              name: "Operating Bank",
            },
          },
          {
            value: "custom_channel_12",
            name: "Marketplace payout",
            is_active: true,
          },
          { value: "retired_method", name: "Retired", is_active: false },
        ],
      }),
    );
    const methods = await new RealPaymentDataSource().paymentMethods(
      "company-12",
    );

    expect(methods.map((method) => method.value)).toEqual([
      "upi",
      "custom_channel_12",
    ]);
    expect(methods[0]).toMatchObject({
      deposit_account_id: 51,
      deposit_account: { id: 51, code: "BANK-01", name: "Operating Bank" },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/payment-methods?is_active=true&per_page=100",
    );
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.get("X-Company-ID")).toBe("company-12");
  });

  it("loads only eligible company deposit accounts and keeps numeric IDs", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: [
          {
            id: 51,
            code: "1010",
            name: "Current Bank Account",
            type: "asset",
            is_group: false,
            is_active: true,
            is_payment_account: true,
          },
          {
            id: 52,
            code: "1011",
            name: "Bank Group",
            type: "asset",
            is_group: true,
            is_active: true,
            is_payment_account: true,
          },
          {
            id: 53,
            code: "1012",
            name: "Archived Bank",
            type: "asset",
            is_group: false,
            is_active: false,
            is_payment_account: true,
          },
          {
            id: 54,
            code: "SYS-AR",
            name: "Trade receivables",
            type: "asset",
            is_group: false,
            is_active: true,
            is_payment_account: false,
          },
        ],
      }),
    );
    const accounts = await new RealPaymentDataSource().depositAccounts(
      "company-12",
    );

    expect(accounts).toMatchObject([
      { id: 51, code: "1010", name: "Current Bank Account" },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/accounts?type=asset&is_active=true&is_payment_account=true&per_page=100",
    );
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("X-Company-ID")).toBe("company-12");
  });

  it("creates a payment ledger and assigns it as a method default", async () => {
    const fetchMock = stubFetch(
      response(201, { data: { id: 51 } }),
      response(200, { data: { id: 12 } }),
    );
    const source = new RealPaymentDataSource();

    await source.createPaymentAccount("company-12", {
      code: "BANK-01",
      name: "Operating Bank",
    });
    await source.updatePaymentMethodDepositAccount("company-12", 12, 51);

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/accounts");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        code: "BANK-01",
        name: "Operating Bank",
        type: "asset",
        is_group: false,
        is_payment_account: true,
      }),
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/v1/payment-methods/12");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({ deposit_account_id: 51 }),
    );
    for (const call of fetchMock.mock.calls) {
      const headers = call[1]?.headers as Headers;
      expect(headers.get("X-Company-ID")).toBe("company-12");
    }
  });

  it("stores the custom method and selected invoice amount on the receipt", async () => {
    const fetchMock = stubFetch(response(200, { data: { id: 21 } }));
    const source = new RealPaymentDataSource();
    const input = {
      financial_year_id: "1",
      payment_date: "2026-11-26",
      party_id: "8",
      account_id: 4,
      payment_method: "custom_channel_12",
      reference: "PAY-12",
      allocations: [{ document_id: "invoice-12", amount: "100.00" }],
    };

    await expect(
      source.createReceipt("company-12", input, "receipt-key-0001"),
    ).resolves.toMatchObject({ id: "21" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/payments/receipts");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify(input));
    expect(input).not.toHaveProperty("amount");
    expect(input.allocations).toEqual([
      { document_id: "invoice-12", amount: "100.00" },
    ]);
  });

  it("preserves invoice identifiers returned with payment allocations", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: {
          id: 21,
          allocations: [
            {
              id: 31,
              invoice_id: 10,
              invoice_number: "INV-0010",
              amount: "50.00",
            },
          ],
        },
      }),
    );
    const payment = await new RealPaymentDataSource().get("company-12", "21");

    expect(payment.allocations).toEqual([
      {
        id: "31",
        invoice_id: "10",
        invoice_number: "INV-0010",
        amount: "50.00",
      },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/payments/21");
  });
});
