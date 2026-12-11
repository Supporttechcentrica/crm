import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getJournalDataSource,
  RealJournalDataSource,
} from "../features/accounting/journalDataSource";
import {
  MockJournalDataSource,
  resetJournalMockData,
} from "../features/accounting/journalMockDataSource";
import { journalDocumentFileError } from "../features/accounting/journalDocuments";
import type {
  JournalCreateInput,
  JournalUpdateInput,
} from "../features/accounting/journalLogic";
import type {
  JournalAccount,
  JournalDetail,
} from "../features/accounting/journalSchemas";

const account: JournalAccount = {
  id: "11",
  code: "1001",
  name: "Cash",
  type: "asset",
  is_active: true,
  is_group: false,
};

const detail: JournalDetail = {
  id: "journal-7",
  financial_year_id: "fy-1",
  document_type: "journal",
  document_number: null,
  entry_date: "2026-04-02T00:00:00.000Z",
  name: "Opening journal",
  payment_method: "cash",
  reference: "ref-1",
  narration: "Opening entry",
  status: "draft",
  total_debit: "100.00",
  total_credit: "100.00",
  created_by: "user-1",
  created_at: "2026-04-02T10:00:00.000Z",
  financial_year: {
    name: "2026-27",
    start_date: "2026-04-01T00:00:00.000Z",
    end_date: "2027-03-31T00:00:00.000Z",
  },
  creator: { name: "Finance user" },
  lines: [
    {
      id: "line-1",
      line_number: 1,
      account_id: "11",
      description: "Cash",
      debit: "100.00",
      credit: "0.00",
      account,
    },
    {
      id: "line-2",
      line_number: 2,
      account_id: "12",
      description: null,
      debit: "0.00",
      credit: "100.00",
      account: {
        id: "12",
        code: "4001",
        name: "Income",
        type: "income",
      },
    },
  ],
};

const createInput: JournalCreateInput = {
  financial_year_id: "fy-1",
  entry_date: "2026-04-02",
  name: "Opening journal",
  payment_method: "bank_transfer",
  reference: "ref-1",
  narration: "Opening entry",
  lines: [
    { account_id: "11", debit: "100.00", credit: "0.00" },
    { account_id: "12", debit: "0.00", credit: "100.00" },
  ],
};

const updateInput: JournalUpdateInput = {
  entry_date: "2026-04-03",
  name: "Updated journal",
  payment_method: "cash",
  reference: "ref-2",
  narration: "Updated entry",
  lines: [
    { account_id: "11", debit: "10.00", credit: "0.00" },
    { account_id: "12", debit: "0.00", credit: "10.00" },
  ],
};

function response(
  status: number,
  payload?: unknown,
  headers: Record<string, string> = {},
) {
  return new Response(payload === undefined ? null : JSON.stringify(payload), {
    status,
    headers: {
      ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
  });
}

function stubFetch(
  handler: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Response | Promise<Response>,
) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) =>
    handler(input, init),
  );
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.setItem("finance-crm:token", "session-token");
  return fetchMock;
}

function parsedUrl(input: string | URL | Request): URL {
  return new URL(String(input), "http://test.local");
}

beforeEach(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "false");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  resetJournalMockData();
});

describe("RealJournalDataSource", () => {
  it("loads every page of journal transactions for the selected party", async () => {
    let responseCount = 0;
    const fetchMock = stubFetch(() => {
      responseCount += 1;
      return response(
        200,
        responseCount === 1
          ? {
              current_page: 1,
              data: [
                {
                  id: 101,
                  source: "journal",
                  source_type: "journal",
                  date: "2026-12-10",
                  amount: "2500.00",
                  reference_no: "JV-2026-0101",
                  description: "Customer invoice settlement",
                  party_id: 42,
                  status: "posted",
                },
              ],
              last_page: 2,
              total: 2,
            }
          : {
              current_page: 2,
              data: [
                {
                  id: 102,
                  source: "journal",
                  source_type: "journal",
                  date: "2026-12-11",
                  amount: "500.00",
                  reference_no: "JV-2026-0102",
                  party_id: 42,
                  status: "posted",
                },
              ],
              last_page: 2,
              total: 2,
            },
      );
    });

    const rows = await new RealJournalDataSource().listPartyTransactions(
      "company-1",
      "42",
      "customer",
    );

    expect(rows).toMatchObject([
      {
        id: "101",
        reference_no: "JV-2026-0101",
        amount: "2500.00",
        party_id: "42",
      },
      { id: "102", reference_no: "JV-2026-0102", party_id: "42" },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchMock.mock.calls) {
      const requestUrl = parsedUrl(url);
      expect(requestUrl.pathname).toBe("/api/v1/transactions");
      expect(Object.fromEntries(requestUrl.searchParams)).toEqual({
        party_id: "42",
        party_type: "customer",
        source: "journal",
        per_page: "100",
        page: requestUrl.searchParams.get("page"),
      });
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBe("Bearer session-token");
      expect(headers.get("X-Company-ID")).toBe("company-1");
    }
    expect(
      fetchMock.mock.calls.map(([url]) =>
        parsedUrl(url).searchParams.get("page"),
      ),
    ).toEqual(["1", "2"]);
  });

  it("loads vendor journal vouchers from the vendor JV endpoint", async () => {
    const fetchMock = stubFetch(() =>
      response(200, {
        data: [
          {
            id: 245,
            financial_year_id: 8,
            vendor_party_document_id: 91,
            document_type: "journal",
            document_number: "JV/26-27/0001",
            entry_date: "2026-12-11",
            reference: "VENDOR-INV-118",
            narration: "Purchase invoice BILL/26-27/0012",
            status: "posted",
            total_debit: "118.00",
            total_credit: "118.00",
            created_at: "2026-12-11T12:15:00.000000Z",
            voided_at: null,
            vendor_party_document: {
              id: 91,
              title: "Vendor invoice",
              invoice_no: "VENDOR-INV-118",
              invoice_date: "2026-12-11",
              amount: "118.00",
              status: "entered",
            },
            financial_year: {
              id: 8,
              name: "2026-27",
              start_date: "2026-04-01",
              end_date: "2027-03-31",
            },
          },
        ],
        links: { first: "page=1", last: "page=1", prev: null, next: null },
        meta: {
          current_page: 1,
          from: 1,
          last_page: 1,
          path: "/api/v1/vendors/34/journal-vouchers",
          per_page: 25,
          to: 1,
          total: 1,
        },
      }),
    );

    await expect(
      new RealJournalDataSource().listPartyTransactions(
        "company-1",
        "34",
        "vendor",
      ),
    ).resolves.toMatchObject([
      {
        id: "245",
        date: "2026-12-11",
        amount: "118.00",
        reference_no: "JV/26-27/0001",
        description: "VENDOR-INV-118",
        status: "posted",
        party_id: "34",
      },
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(parsedUrl(url).pathname).toBe("/api/v1/vendors/34/journal-vouchers");
    expect(parsedUrl(url).searchParams.get("page")).toBeNull();
    expect(parsedUrl(url).searchParams.get("per_page")).toBe("100");
    expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
  });

  it("maps vendor JV fields from the paginator data rows", async () => {
    stubFetch(() =>
      response(200, {
        data: [
          {
            id: 246,
            jv_number: "JV/26-27/0002",
            jv_reference: "SUPPLIER-INV-2",
            jv_status: "posted",
          },
        ],
        links: { first: "page=1", last: "page=1", prev: null, next: null },
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
      }),
    );

    await expect(
      new RealJournalDataSource().listPartyTransactions(
        "company-1",
        "34",
        "vendor",
      ),
    ).resolves.toMatchObject([
      {
        id: "246",
        reference_no: "JV/26-27/0002",
        description: "SUPPLIER-INV-2",
        status: "posted",
        party_id: "34",
      },
    ]);
  });

  it("follows cursor pages from the vendor JV paginator data array", async () => {
    let responseCount = 0;
    const fetchMock = stubFetch(() => {
      responseCount += 1;
      return response(
        200,
        responseCount === 1
          ? {
              data: [
                {
                  id: 247,
                  document_number: "JV/26-27/0003",
                  reference: "VENDOR-INV-3",
                  status: "posted",
                },
              ],
              next_cursor: "next-jv",
            }
          : {
              data: [
                {
                  id: 248,
                  document_number: "JV/26-27/0004",
                  reference: "VENDOR-INV-4",
                  status: "draft",
                },
              ],
              next_cursor: null,
            },
      );
    });

    await expect(
      new RealJournalDataSource().listPartyTransactions(
        "company-1",
        "34",
        "vendor",
      ),
    ).resolves.toMatchObject([
      {
        id: "247",
        reference_no: "JV/26-27/0003",
        description: "VENDOR-INV-3",
        status: "posted",
        party_id: "34",
      },
      {
        id: "248",
        reference_no: "JV/26-27/0004",
        description: "VENDOR-INV-4",
        status: "draft",
        party_id: "34",
      },
    ]);

    const requests = fetchMock.mock.calls.map(([url]) => parsedUrl(url));
    expect(requests[0]?.searchParams.get("per_page")).toBe("100");
    expect(requests[0]?.searchParams.has("cursor")).toBe(false);
    expect(requests[1]?.searchParams.get("cursor")).toBe("next-jv");
    expect(requests).toHaveLength(2);
  });

  it("uses page-number filters and authenticated company-scoped headers", async () => {
    const fetchMock = stubFetch(() =>
      response(200, {
        data: [detail],
        current_page: 2,
        last_page: 4,
        per_page: 50,
        total: 151,
      }),
    );
    const page = await new RealJournalDataSource().list("company-1", {
      financial_year_id: "fy-1",
      status: "draft",
      from_date: "2026-04-01",
      to_date: "2026-04-30",
      per_page: 50,
      page: 2,
    });
    expect(page).toMatchObject({
      current_page: 2,
      last_page: 4,
      per_page: 50,
      total: 151,
      data: [{ id: "journal-7" }],
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    const requestUrl = parsedUrl(url);
    expect(requestUrl.pathname).toBe("/api/v1/journals");
    expect(Object.fromEntries(requestUrl.searchParams)).toEqual({
      per_page: "50",
      page: "2",
      financial_year_id: "fy-1",
      status: "draft",
      from_date: "2026-04-01",
      to_date: "2026-04-30",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.get("X-Company-ID")).toBe("company-1");
    expect(headers.has("Idempotency-Key")).toBe(false);
  });

  it("sends a trimmed voucher-name search to the journal list endpoint", async () => {
    const fetchMock = stubFetch(() =>
      response(200, {
        data: [detail],
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
      }),
    );
    await new RealJournalDataSource().list("company-1", {
      name: "  April adjustment  ",
      per_page: 25,
      page: 1,
    });

    const [url] = fetchMock.mock.calls[0]!;
    const requestUrl = parsedUrl(url);
    expect(requestUrl.pathname).toBe("/api/v1/journals");
    expect(requestUrl.searchParams.get("name")).toBe("April adjustment");
  });

  it("parses nested paginator metadata and omits unset filters", async () => {
    const fetchMock = stubFetch(() =>
      response(200, {
        data: {
          data: [detail],
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 1,
        },
      }),
    );
    const result = await new RealJournalDataSource().list("company-1", {
      per_page: 25,
      page: 1,
    });
    expect(result.data).toHaveLength(1);
    const query = parsedUrl(fetchMock.mock.calls[0]![0]).searchParams;
    expect(query.has("status")).toBe(false);
    expect(query.has("financial_year_id")).toBe(false);
  });

  it("creates an asset account and parses the returned account ID", async () => {
    const fetchMock = stubFetch(() =>
      response(201, {
        data: {
          id: 15,
          code: "1015",
          name: "Office Equipment",
          type: "asset",
          is_active: true,
          is_group: false,
        },
      }),
    );

    const account = await new RealJournalDataSource().createAccount(
      "company-1",
      { code: "1015", name: "Office Equipment" },
    );

    expect(account).toMatchObject({
      id: "15",
      code: "1015",
      name: "Office Equipment",
      type: "asset",
      is_active: true,
      is_group: false,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(parsedUrl(url).pathname).toBe("/api/v1/accounts");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      code: "1015",
      name: "Office Equipment",
      type: "asset",
    });
  });

  it("uses metadata string totals and falls back to requested page values", async () => {
    stubFetch(() =>
      response(200, {
        data: { data: [detail] },
        meta: {
          current_page: "2.5",
          per_page: "invalid",
          last_page: "3",
          total: "51",
        },
      }),
    );
    const result = await new RealJournalDataSource().list("company-1", {
      per_page: 50,
      page: 2,
    });
    expect(result).toMatchObject({
      current_page: 2,
      last_page: 3,
      per_page: 50,
      total: 51,
    });
  });

  it("rejects a bare non-paginator response", async () => {
    stubFetch(() => response(200, [detail]));
    await expect(
      new RealJournalDataSource().list("company-1", {
        per_page: 25,
        page: 1,
      }),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("loads account pages sequentially, filtering inactive and group accounts", async () => {
    const fetchMock = stubFetch((input) => {
      const page = parsedUrl(input).searchParams.get("page");
      return response(
        200,
        page === "1"
          ? {
              data: [
                account,
                { ...account, id: 12, is_active: false },
                { ...account, id: 13, is_group: true },
              ],
              current_page: 1,
              last_page: 2,
            }
          : {
              data: [{ ...account, id: 14, code: "1002" }],
              current_page: 2,
              last_page: 2,
            },
      );
    });
    const result = await new RealJournalDataSource().listAccounts("company-1");
    expect(result.data.map((item) => item.id)).toEqual(["11", "14"]);
    expect(result.capped).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      parsedUrl(fetchMock.mock.calls[1]![0]).searchParams.get("page"),
    ).toBe("2");
  });

  it("supports bare account arrays and marks the ten-page safety cap", async () => {
    const bareFetch = stubFetch(() => response(200, [account]));
    expect(
      await new RealJournalDataSource().listAccounts("company-1"),
    ).toMatchObject({ data: [{ id: "11" }], capped: false });
    expect(bareFetch).toHaveBeenCalledTimes(1);

    const cappedFetch = stubFetch(() =>
      response(200, {
        data: Array.from({ length: 100 }, (_, index) => ({
          ...account,
          id: index + 1,
        })),
        current_page: 1,
        last_page: 12,
      }),
    );
    const result = await new RealJournalDataSource().listAccounts("company-1");
    expect(result.data).toHaveLength(1000);
    expect(result.capped).toBe(true);
    expect(cappedFetch).toHaveBeenCalledTimes(10);
  });

  it("caps full account pages when the server omits pagination metadata", async () => {
    const fetchMock = stubFetch(() =>
      response(
        200,
        Array.from({ length: 100 }, (_, index) => ({
          ...account,
          id: index + 1,
        })),
      ),
    );
    const result = await new RealJournalDataSource().listAccounts("company-1");
    expect(result).toMatchObject({ capped: true });
    expect(result.data).toHaveLength(1000);
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("parses nested account collections and excludes rows without confirmed flags", async () => {
    stubFetch(() =>
      response(200, {
        data: {
          data: [
            account,
            { ...account, id: "unknown-active", is_active: undefined },
            { ...account, id: "unknown-group", is_group: true },
          ],
          meta: { last_page: "1" },
        },
      }),
    );
    const result = await new RealJournalDataSource().listAccounts("company-1");
    expect(result.data.map((item) => item.id)).toEqual(["11"]);
    expect(result.capped).toBe(false);
  });

  it("rejects malformed account pages", async () => {
    stubFetch(() => response(200, { data: [{ id: "missing fields" }] }));
    await expect(
      new RealJournalDataSource().listAccounts("company-1"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("uses the existing financial-year loader and filters open years", async () => {
    const fetchMock = stubFetch(() =>
      response(200, {
        data: [
          {
            id: 1,
            name: "2026-27",
            start_date: "2026-04-01",
            end_date: "2027-03-31",
            status: "open",
          },
          {
            id: 2,
            name: "2025-26",
            start_date: "2025-04-01",
            end_date: "2026-03-31",
            status: "closed",
          },
        ],
      }),
    );
    const source = new RealJournalDataSource();
    expect(await source.listOpenFinancialYears("company-1")).toMatchObject([
      { id: "1", status: "open" },
    ]);
    expect(await source.listFinancialYears("company-1")).toHaveLength(2);
    expect(parsedUrl(fetchMock.mock.calls[0]![0]).pathname).toBe(
      "/api/v1/financial-years",
    );
  });

  it("accepts bare detail and wrapped create responses with no idempotency key", async () => {
    const fetchMock = stubFetch((input) => {
      if (String(input).includes("/journals?")) {
        return response(200, {
          data: [],
          current_page: 1,
          last_page: 1,
          total: 0,
        });
      }
      if (String(input).includes("/journals/journal-7")) {
        return response(200, detail);
      }
      return response(201, { data: detail });
    });
    const source = new RealJournalDataSource();
    expect(await source.get("company-1", "journal-7")).toMatchObject({
      id: "journal-7",
      payment_method: "cash",
    });
    expect(await source.create("company-1", createInput)).toMatchObject({
      id: "journal-7",
    });
    const [, init] = fetchMock.mock.calls[1]!;
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(createInput);
    expect(new Headers(init?.headers).has("Idempotency-Key")).toBe(false);
  });

  it("sends a draft update with PATCH and never changes the financial year", async () => {
    const fetchMock = stubFetch(() => response(200, { data: detail }));
    await new RealJournalDataSource().update(
      "company-1",
      "journal-7",
      updateInput,
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/journals/journal-7");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual(updateInput);
    expect(JSON.parse(String(init?.body))).not.toHaveProperty(
      "financial_year_id",
    );
  });

  it("sends optional journal files and document metadata as multipart data", async () => {
    const fetchMock = stubFetch(() => response(201, { data: detail }));
    const file = new File(["voucher"], "supporting.pdf", {
      type: "application/pdf",
    });
    await new RealJournalDataSource().create("company-1", {
      ...createInput,
      file,
      document: "document-ref",
      document_title: "Supporting schedule",
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(parsedUrl(url).pathname).toBe("/api/v1/journals");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).has("Content-Type")).toBe(false);
    const form = init?.body as FormData;
    expect(form.get("file")).toBe(file);
    expect(form.get("document")).toBe("document-ref");
    expect(form.get("document_title")).toBe("Supporting schedule");
    expect(form.get("financial_year_id")).toBe("fy-1");
    expect(form.get("lines[0][account_id]")).toBe("11");
    expect(form.get("lines[1][credit]")).toBe("100.00");
  });

  it("uploads and lists journal documents through the company-scoped endpoint", async () => {
    const file = new File(["voucher"], "supporting.png", {
      type: "image/png",
    });
    const fetchMock = stubFetch((_input, init) => {
      if (init?.method === "POST") return response(201, { data: [] });
      return response(200, {
        data: [{ id: 8, title: "Evidence", file_name: "supporting.png" }],
      });
    });
    const source = new RealJournalDataSource();
    await source.uploadDocument("company-1", "journal/7", file, "Evidence");
    expect(await source.listDocuments("company-1", "journal/7")).toMatchObject([
      { id: "8", title: "Evidence", file_name: "supporting.png" },
    ]);

    const [uploadUrl, uploadInit] = fetchMock.mock.calls[0]!;
    expect(parsedUrl(uploadUrl).pathname).toBe(
      "/api/v1/journals/journal%2F7/documents",
    );
    expect(uploadInit?.method).toBe("POST");
    const headers = new Headers(uploadInit?.headers);
    expect(headers.get("X-Company-ID")).toBe("company-1");
    expect(headers.has("Content-Type")).toBe(false);
    expect((uploadInit?.body as FormData).get("file")).toBe(file);
    expect((uploadInit?.body as FormData).get("type")).toBe("journal_voucher");
    expect((uploadInit?.body as FormData).get("title")).toBe("Evidence");

    const [listUrl, listInit] = fetchMock.mock.calls[1]!;
    expect(parsedUrl(listUrl).pathname).toBe(
      "/api/v1/journals/journal%2F7/documents",
    );
    expect(listInit?.method).toBeUndefined();
  });

  it("deletes a journal attachment through the company-scoped document endpoint", async () => {
    const fetchMock = stubFetch(() => response(204));
    await new RealJournalDataSource().deleteDocument("company-1", "document/7");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(parsedUrl(url).pathname).toBe("/api/v1/documents/document%2F7");
    expect(init?.method).toBe("DELETE");
    expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
  });

  it("rejects unsupported journal attachment files before sending a request", async () => {
    const fetchMock = stubFetch(() => response(200, { data: [] }));
    const file = new File(["not an image"], "payload.exe", {
      type: "application/octet-stream",
    });
    await expect(
      new RealJournalDataSource().uploadDocument(
        "company-1",
        "journal-7",
        file,
      ),
    ).rejects.toMatchObject({
      status: 422,
      message: "Choose a PDF, JPEG, or PNG file.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts files at the 10 MB limit and rejects larger files", () => {
    const maxFile = new File([new Uint8Array(10 * 1024 * 1024)], "file.pdf", {
      type: "application/pdf",
    });
    const oversizedFile = new File(
      [new Uint8Array(10 * 1024 * 1024 + 1)],
      "file.pdf",
      { type: "application/pdf" },
    );
    expect(journalDocumentFileError(maxFile)).toBeNull();
    expect(journalDocumentFileError(oversizedFile)).toBe(
      "Choose a PDF, JPEG, or PNG file no larger than 10 MB.",
    );
  });

  it("distinguishes immediate posting from approval submission", async () => {
    const fetchMock = stubFetch(() =>
      response(200, { data: { ...detail, status: "posted" } }),
    );
    const posted = await new RealJournalDataSource().post(
      "company-1",
      "journal-7",
    );
    expect(posted).toMatchObject({
      responseStatus: 200,
      journal: { status: "posted" },
    });
    expect(fetchMock.mock.calls[0]![1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[0]![1]?.body).toBeUndefined();

    stubFetch(() =>
      response(202, {
        data: detail,
        approval: {
          id: 99,
          action: "journal.post",
          subject_type: "journal_entry",
          subject_id: "journal-7",
          status: "pending",
        },
      }),
    );
    expect(
      await new RealJournalDataSource().post("company-1", "journal-7"),
    ).toMatchObject({
      responseStatus: 202,
      journal: { status: "draft" },
      approval: { id: "99", status: "pending" },
    });
  });

  it.each([
    ["unexpected successful status", 200, { data: detail }],
    [
      "approval with an unexpected state",
      202,
      {
        data: detail,
        approval: {
          action: "journal.post",
          subject_type: "journal_entry",
          subject_id: "journal-7",
          status: "approved",
        },
      },
    ],
    ["empty response", 204, undefined],
  ])("rejects %s from the post endpoint", async (_label, status, payload) => {
    stubFetch(() => response(status as number, payload));
    await expect(
      new RealJournalDataSource().post("company-1", "journal-7"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("deletes a draft through a bodyless request", async () => {
    const fetchMock = stubFetch(() => response(204));
    await expect(
      new RealJournalDataSource().deleteDraft("company-1", "journal-7"),
    ).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/journals/journal-7");
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBeUndefined();
  });

  it.each([
    [
      422,
      {
        message: "Invalid fields.",
        errors: { "lines.0.account_id": ["Choose an account."] },
      },
      0,
      "Invalid fields.",
    ],
    [409, { message: "Voucher is locked." }, 0, "Voucher is locked."],
    [403, { message: "Permission denied." }, 0, "Permission denied."],
    [404, { message: "Voucher not found." }, 0, "Voucher not found."],
    [429, { message: "Wait before retrying." }, 13, "Wait before retrying."],
  ])(
    "preserves HTTP %i errors and request metadata",
    async (status, payload, _retry, message) => {
      stubFetch(() =>
        response(status as number, payload, {
          "X-Request-ID": "request-header",
          ...(status === 429 ? { "Retry-After": "13" } : {}),
        }),
      );
      const expected = {
        status,
        message,
        requestId: "request-header",
        ...(status === 429 ? { retryAfterSeconds: 13 } : {}),
      };
      await expect(
        new RealJournalDataSource().get("company-1", "missing"),
      ).rejects.toMatchObject(expected);
      if (status === 422) {
        await expect(
          new RealJournalDataSource().get("company-1", "missing"),
        ).rejects.toMatchObject({
          errors: { "lines.0.account_id": ["Choose an account."] },
        });
      }
    },
  );

  it("rejects malformed lists and details as contract errors", async () => {
    stubFetch(() => response(200, { data: [], current_page: 1 }));
    await expect(
      new RealJournalDataSource().list("company-1", {
        per_page: 25,
        page: 1,
      }),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
    stubFetch(() => response(200, { data: { id: "missing" } }));
    await expect(
      new RealJournalDataSource().get("company-1", "missing"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("rejects a malformed approval envelope and invalid financial-year data", async () => {
    stubFetch(() =>
      response(202, {
        data: detail,
        approval: { action: "journal.post", status: "pending" },
      }),
    );
    await expect(
      new RealJournalDataSource().post("company-1", "journal-7"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });

    stubFetch(() =>
      response(200, {
        data: [
          {
            id: "fy-1",
            name: 2026,
            start_date: "2026-04-01",
            end_date: "2027-03-31",
          },
        ],
      }),
    );
    await expect(
      new RealJournalDataSource().listFinancialYears("company-1"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("passes abort signals through the hardened client", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = stubFetch((_input, init) => {
      if (init?.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      return response(200, { data: detail });
    });
    await expect(
      new RealJournalDataSource().get(
        "company-1",
        "journal-7",
        controller.signal,
      ),
    ).rejects.toMatchObject({ status: 0, kind: "aborted" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("MockJournalDataSource", () => {
  it("removes uploaded journal documents by document ID", async () => {
    const source = new MockJournalDataSource();
    const journal = await source.create("company-1", createInput);
    await source.uploadDocument(
      "company-1",
      journal.id,
      new File(["evidence"], "evidence.pdf", { type: "application/pdf" }),
      "Evidence",
    );
    const [document] = await source.listDocuments("company-1", journal.id);
    expect(document?.id).toBeDefined();

    await source.deleteDocument("company-1", document!.id!);

    expect(await source.listDocuments("company-1", journal.id)).toEqual([]);
    await expect(
      source.deleteDocument("company-1", document!.id!),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("filters voucher names case-insensitively before pagination", async () => {
    const page = await new MockJournalDataSource().list("company-1", {
      name: "SAMPLE JOURNAL",
      per_page: 25,
      page: 1,
    });

    expect(page).toMatchObject({
      total: 1,
      data: [{ name: "Sample journal" }],
    });
  });

  it("filters and pages vouchers, and returns cloned account and year lists", async () => {
    const source = new MockJournalDataSource();
    const page = await source.list("company-1", {
      status: "draft",
      financial_year_id: "fake-fy-1",
      from_date: "2026-04-01",
      to_date: "2026-04-30",
      per_page: 25,
      page: 1,
    });
    expect(page).toMatchObject({
      total: 1,
      current_page: 1,
      data: [{ status: "draft" }],
    });
    expect(
      await source.list("company-1", {
        status: "posted",
        per_page: 25,
        page: 1,
      }),
    ).toMatchObject({ total: 0, last_page: 1, data: [] });
    const accounts = await source.listAccounts("company-1");
    accounts.data[0]!.name = "Changed locally";
    expect((await source.listAccounts("company-1")).data[0]?.name).toBe(
      "Sample Cash",
    );
    expect(await source.listOpenFinancialYears("company-1")).toHaveLength(1);
    expect(await source.listFinancialYears("company-1")).toHaveLength(1);
  });

  it("creates, updates, posts balanced drafts, and deletes drafts", async () => {
    const source = new MockJournalDataSource();
    const created = await source.create("company-1", createInput);
    expect(created.status).toBe("draft");
    expect(created.total_debit).toBe("100.00");
    const updated = await source.update("company-1", created.id, updateInput);
    expect(updated.narration).toBe("Updated entry");
    expect(updated.financial_year_id).toBe("fy-1");

    const balancedInput = {
      ...updateInput,
      lines: [
        { account_id: "fake-account-cash", debit: "10.00", credit: "0.00" },
        { account_id: "fake-account-income", debit: "0.00", credit: "10.00" },
      ],
    };
    const balanced = await source.update(
      "company-1",
      created.id,
      balancedInput,
    );
    const posted = await source.post("company-1", balanced.id);
    expect(posted).toMatchObject({
      responseStatus: 200,
      journal: { status: "posted", document_number: expect.any(String) },
    });
    await expect(
      source.deleteDraft("company-1", created.id),
    ).rejects.toMatchObject({
      status: 409,
    });

    const toDelete = await source.create("company-1", createInput);
    await expect(
      source.deleteDraft("company-1", toDelete.id),
    ).resolves.toBeUndefined();
    await expect(source.get("company-1", toDelete.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("preserves safe fallbacks for missing mock year and account records", async () => {
    const source = new MockJournalDataSource();
    const created = await source.create("company-1", {
      ...createInput,
      financial_year_id: "missing-year",
      lines: [
        { account_id: "missing-account", debit: "1.00", credit: "0.00" },
        { account_id: "missing-account-2", debit: "0.00", credit: "1.00" },
      ],
    });
    expect(created.financial_year).toBeUndefined();
    expect(created.lines[0]?.account).toBeUndefined();

    const updated = await source.update("company-1", created.id, {
      ...updateInput,
      lines: [
        ...updateInput.lines,
        { account_id: "missing-account-3", debit: "0.00", credit: "0.00" },
      ],
    });
    expect(updated.financial_year).toBeUndefined();
    expect(updated.lines[2]?.id).toBe("fake-journal-line-3");
    expect(updated.lines[2]?.account).toBeUndefined();
  });

  it("reports missing records, immutable records, and unbalanced post attempts", async () => {
    const source = new MockJournalDataSource();
    await expect(source.get("company-1", "missing")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      source.update("company-1", "missing", updateInput),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(source.post("company-1", "missing")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      source.deleteDraft("company-1", "missing"),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      source.post("company-1", "fake-journal-draft"),
    ).rejects.toMatchObject({
      status: 422,
    });

    const balanced = await source.create("company-1", {
      ...createInput,
      lines: [
        { account_id: "fake-account-cash", debit: "1.00", credit: "0.00" },
        { account_id: "fake-account-income", debit: "0.00", credit: "1.00" },
      ],
    });
    await source.post("company-1", balanced.id);
    await expect(
      source.update("company-1", balanced.id, updateInput),
    ).rejects.toMatchObject({ status: 409 });
    await expect(source.post("company-1", balanced.id)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("uses the mock source only in development mock mode", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    expect(await getJournalDataSource()).toBeInstanceOf(MockJournalDataSource);
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    expect(await getJournalDataSource()).toBeInstanceOf(RealJournalDataSource);
  });
});
