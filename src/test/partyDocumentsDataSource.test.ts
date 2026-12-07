import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPartyDocumentsDataSource,
  type PartyDocument,
  type PendingSummary,
} from "../features/masters/partyDocumentsDataSource";

const response = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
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
      .mockResolvedValueOnce(response({ data: document }));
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
    await expect(api.upload("party-1", form)).resolves.toMatchObject(document);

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
});
