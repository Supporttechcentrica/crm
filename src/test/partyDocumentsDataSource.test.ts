import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPartyDocumentsDataSource,
  type PartyDocument,
  type PendingSummary,
} from "../features/masters/partyDocumentsDataSource";

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const document: PartyDocument = {
  id: "doc-1",
  party_id: "party-1",
  type: "bill",
  title: "Test bill",
  file_name: "bill.pdf",
  status: "not_entered",
  received_on: "2026-12-01",
};

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("Party documents API", () => {
  it("uses the company scope for summary, filtered listing, and multipart upload", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          data: {
            party_type: "vendor",
            official_outstanding: "100.00",
            overdue: { amount: "20.00", count: 1 },
            due_in_7_days: { amount: "30.00", count: 2 },
            awaiting_entry: { count: 1, total: "40.00", oldest_days: 3 },
            agreements_expiring_soon: [],
          } satisfies PendingSummary,
        }),
      )
      .mockResolvedValueOnce(
        response({
          data: [document],
          current_page: 1,
          last_page: 1,
          per_page: 10,
          total: 1,
        }),
      )
      .mockResolvedValueOnce(response({ data: document }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const api = getPartyDocumentsDataSource("company-1");

    await expect(api.summary("party-1")).resolves.toMatchObject({
      party_type: "vendor",
      awaiting_entry: { total: "40.00" },
    });
    await expect(
      api.list("party-1", {
        status: "not_entered",
        type: "bill",
        date_from: "2026-12-01",
        page: 1,
        per_page: 10,
      }),
    ).resolves.toMatchObject({ data: [document], total: 1 });
    const form = new FormData();
    form.set(
      "file",
      new File(["pdf"], "bill.pdf", { type: "application/pdf" }),
    );
    await expect(api.upload("party-1", form)).resolves.toMatchObject({
      document,
      responseStatus: 201,
    });

    const requests = fetchMock.mock.calls.map(([url, init]) => ({
      url: new URL(String(url), "http://localhost"),
      init: init as RequestInit,
    }));
    expect(requests.map(({ url }) => url.pathname)).toEqual([
      "/api/v1/parties/party-1/pending-summary",
      "/api/v1/parties/party-1/documents",
      "/api/v1/parties/party-1/documents",
    ]);
    expect(
      requests.every(
        ({ init }) =>
          new Headers(init.headers).get("X-Company-ID") === "company-1",
      ),
    ).toBe(true);
    expect(requests[1].url.searchParams.get("status")).toBe("not_entered");
    expect(requests[1].url.searchParams.get("direction")).toBe("desc");
    expect(requests[2].init.body).toBe(form);
  });

  it("reads nested financial overview data and preserves a 202 entry status", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          data: {
            party_type: "vendor",
            financial_overview: {
              issued_purchases: "100.00",
              payments_made: "50.00",
              outstanding_payable: "50.00",
              overdue_payable: "0.00",
              advances: "0.00",
            },
            official_outstanding: "50.00",
            overdue: { amount: "0.00", count: 0 },
            due_in_7_days: { amount: "0.00", count: 0 },
            awaiting_entry: { count: 1, total: "40.00", oldest_days: 3 },
            agreements_expiring_soon: [],
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: document }), {
          status: 202,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const api = getPartyDocumentsDataSource("company-1");

    await expect(api.summary("party-1")).resolves.toMatchObject({
      financial_overview: { outstanding_payable: "50.00" },
      awaiting_entry: { total: "40.00" },
    });
    await expect(
      api.enter("party-1", "doc-1", {
        invoice_no: "INV-1",
        invoice_date: "2026-11-28",
        amount: "200.00",
      }),
    ).resolves.toMatchObject({ document, responseStatus: 202 });

    expect(String(fetchMock.mock.calls[1][0])).toContain(
      "/api/v1/parties/party-1/documents/doc-1/enter",
    );
  });

  it("uses vendor-scoped document routes and sends payment idempotency keys", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const uploadedDocument = {
      ...document,
      journal_voucher_number: "JV/26-27/0001",
      journal_voucher_financial_year_id: 1,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          data: [document],
          current_page: 1,
          last_page: 1,
          per_page: 10,
          total: 1,
        }),
      )
      .mockResolvedValueOnce(response({ data: document }))
      .mockResolvedValueOnce(response({ data: [] }))
      .mockResolvedValueOnce(response({ data: document }))
      .mockResolvedValueOnce(response({ data: { status: "issued" } }))
      .mockResolvedValueOnce(
        response({ data: { data: uploadedDocument } }, 201),
      )
      .mockResolvedValueOnce(response({ data: document }, 202))
      .mockResolvedValueOnce(response({ data: document }));
    vi.stubGlobal("fetch", fetchMock);
    const api = getPartyDocumentsDataSource("company-1", "vendor");

    await api.list("party-1", { page: 1, per_page: 10 });
    await api.getDocument("party-1", "doc-1");
    await api.logs("party-1", "doc-1");
    await api.download("party-1", "doc-1");
    await expect(api.linkedBillStatus("purchase-1")).resolves.toBe("issued");
    const form = new FormData();
    form.set(
      "file",
      new File(["pdf"], "bill.pdf", { type: "application/pdf" }),
    );
    form.set("type", "bill");
    form.set("title", "Test bill");
    await expect(api.upload("party-1", form)).resolves.toMatchObject({
      document: {
        id: "doc-1",
        journal_voucher_number: "JV/26-27/0001",
        journal_voucher_financial_year_id: 1,
      },
      responseStatus: 201,
    });
    await expect(
      api.enter("party-1", "doc-1", {
        invoice_no: "VENDOR-100",
        invoice_date: "2026-12-11",
        amount: "118.00",
      }),
    ).resolves.toMatchObject({ responseStatus: 202 });
    await api.recordPayment(
      "party-1",
      "doc-1",
      {
        amount: "25.00",
        date: "2026-12-12",
        mode: "bank_transfer",
        account_id: 12,
        reference: "PAY-1",
      },
      "stable-payment-key",
    );

    const requests = fetchMock.mock.calls.map(([url, init]) => ({
      url: new URL(String(url), "http://localhost"),
      init: init as RequestInit,
    }));
    expect(requests.map(({ url }) => url.pathname)).toEqual([
      "/api/v1/parties/party-1/documents",
      "/api/v1/vendors/party-1/documents/doc-1",
      "/api/v1/vendors/party-1/documents/doc-1/logs",
      "/api/v1/vendors/party-1/documents/doc-1/download",
      "/api/v1/purchases/documents/purchase-1",
      "/api/v1/parties/party-1/documents",
      "/api/v1/parties/party-1/documents/doc-1/enter",
      "/api/v1/vendors/party-1/documents/doc-1/payments",
    ]);
    expect(requests[0].url.searchParams.has("category")).toBe(false);
    expect(requests[5].init.body).toBe(form);
    expect(new Headers(requests[7].init.headers).get("Idempotency-Key")).toBe(
      "stable-payment-key",
    );
    expect(JSON.parse(String(requests[7].init.body))).toEqual({
      amount: "25.00",
      date: "2026-12-12",
      mode: "bank_transfer",
      account_id: 12,
      reference: "PAY-1",
    });
    expect(
      requests.some(({ url }) => url.pathname.startsWith("/api/v1/journals")),
    ).toBe(false);
  });

  it("uses a nested journal entry number when the document omits the JV field", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      response(
        {
          data: {
            ...document,
            journal_entry: { document_number: "JV/26-27/0002" },
          },
        },
        202,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const api = getPartyDocumentsDataSource("company-1", "vendor");
    const form = new FormData();

    await expect(api.upload("party-1", form)).resolves.toMatchObject({
      document: { journal_voucher_number: "JV/26-27/0002" },
      responseStatus: 202,
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/api/v1/parties/party-1/documents",
    );
  });
});
