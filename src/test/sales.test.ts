import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  openFinancialYearSchema,
  salesCursorSchema,
  salesDocumentSchema,
  salesLineSchema,
  salesVariantSchema,
  shareCursorSchema,
  shareSchema,
  warehouseSchema,
} from "../features/sales/salesSchemas";
import {
  allowedConversionTargets,
  createCursorStack,
  documentTypeLabel,
  estimateLines,
  estimateSalesAmounts,
  validateIdempotencyKey,
} from "../features/sales/salesLogic";
import {
  getSalesDataSource,
  isSalesMockMode,
  RealSalesDataSource,
} from "../features/sales/salesDataSource";
import {
  MockSalesDataSource,
  resetSalesMockData,
} from "../features/sales/salesMockDataSource";
import { abortInFlightRequests } from "../shared/api/httpClient";

const sampleDocument = {
  id: "doc-1",
  document_type: "sales_invoice",
  status: "draft",
  document_date: "2026-11-23",
  party_id: "party-1",
  lines: [],
  totals: { grand_total: "0.00" },
};

function respond(
  status: number,
  body: unknown,
  headers: Record<string, string> = { "content-type": "application/json" },
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers,
        }),
    ),
  );
}

function parsedUrl(input: RequestInfo | URL): URL {
  return new URL(String(input), "https://finance.test");
}

beforeEach(() => {
  sessionStorage.setItem("finance-crm:token", "test-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("sales schemas", () => {
  it("accepts direct, wrapped, and tolerant document and cursor shapes", () => {
    expect(salesDocumentSchema.safeParse(sampleDocument).success).toBe(true);
    expect(
      salesCursorSchema.safeParse({
        data: [sampleDocument],
        next_cursor: "n",
        prev_cursor: "p",
        next: "n2",
        previous: "p2",
        extra: true,
      }).success,
    ).toBe(true);
    expect(
      salesCursorSchema.safeParse({
        data: [sampleDocument],
        next: null,
        previous: null,
      }).success,
    ).toBe(true);
    expect(
      salesDocumentSchema.safeParse({
        ...sampleDocument,
        totals: null,
        lines: [
          {
            id: 1,
            variant_id: 2,
            variant: {
              id: 2,
              name: "Service",
              sku: null,
              tracking_mode: "none",
              unit: "hr",
            },
            description: null,
            quantity: "1.250",
            unit_price: "10.00",
            discount_percent: "0.00",
            hsn_sac_code: null,
            unit: null,
            taxable_value: "10.00",
            cgst_amount: "0.00",
            sgst_amount: "0.00",
            igst_amount: "0.00",
            cess_amount: "0.00",
            tax_amount: "0.00",
            line_total: "10.00",
            total: "10.00",
            tracking_mode: "none",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("accepts server settlement amounts on invoice documents", () => {
    expect(
      salesDocumentSchema.parse({
        ...sampleDocument,
        paid_amount: "0.00",
        settled_amount: "7500.00",
        tds_adjusted_amount: "7500.00",
        balance: "42500.00",
        totals: { grand_total: "50000.00" },
      }),
    ).toMatchObject({
      paid_amount: "0.00",
      settled_amount: "7500.00",
      tds_adjusted_amount: "7500.00",
      balance: "42500.00",
    });
  });

  it("validates optional reference, warehouse, variant, and share schemas", () => {
    expect(
      openFinancialYearSchema.parse({
        id: 1,
        code: "2026-27",
        start_date: "2026-04-01",
        end_date: "2027-03-31",
        status: "open",
      }).id,
    ).toBe("1");
    expect(
      warehouseSchema.parse({
        id: "wh-1",
        name: "Main",
        code: null,
        is_active: true,
      }).name,
    ).toBe("Main");
    expect(
      salesVariantSchema.parse({
        id: 1,
        name: "A",
        sku: null,
        unit: null,
        product_type: "product",
        tracking_mode: "batch",
      }).id,
    ).toBe("1");
    expect(
      salesVariantSchema.parse({
        id: "v",
        name: "B",
        type: "service",
        unit_name: "hr",
      }).type,
    ).toBe("service");
    expect(
      shareSchema.parse({ id: 1, status: "queued", channel: "email" }).id,
    ).toBe("1");
    expect(
      shareCursorSchema.parse({
        data: [{ id: "s", status: "sent" }],
        next_cursor: null,
      }).data,
    ).toHaveLength(1);
    expect(
      openFinancialYearSchema.safeParse({ name: "missing id" }).success,
    ).toBe(false);
    expect(warehouseSchema.safeParse({ id: "wh", name: 7 }).success).toBe(
      false,
    );
  });

  it("normalizes paid invoice status and rejects unknown statuses", () => {
    const parsedLine = salesLineSchema.parse({
      quantity: "1.250",
      unit_price: 125,
      server_extension: "kept",
    });
    expect(parsedLine.quantity).toBe("1.250");
    expect(parsedLine.unit_price).toBe("125");
    expect(parsedLine.server_extension).toBe("kept");
    const paidList = salesCursorSchema.parse({
      data: [{ ...sampleDocument, status: "paid" }],
    });
    expect(paidList.data[0]?.status).toBe("issued");
    expect(
      salesDocumentSchema.safeParse({ ...sampleDocument, status: "posted" })
        .success,
    ).toBe(false);
  });
});

describe("sales logic", () => {
  it("supports next and previous cursor stack transitions", () => {
    const empty = createCursorStack();
    expect(empty.previousCursor()).toBeNull();
    empty.pushNext("page-1");
    empty.pushNext("page-2");
    expect(empty.getCursor()).toBe("page-2");
    expect(empty.previousCursor()).toBe("page-1");

    const initialized = createCursorStack("page-1");
    initialized.pushNext("page-2");
    expect(initialized.previousCursor()).toBe("page-1");
  });

  it("estimates only subtotal, discount, and taxable values with money helpers", () => {
    expect(
      estimateLines([
        {
          quantity: "2.000",
          unit_price: "100.00",
          discount_percent: "10",
        },
      ]),
    ).toEqual({
      subtotal: "200.00",
      discount_total: "20.00",
      taxable_value: "180.00",
    });
    expect(
      estimateLines([{ quantity: "", unit_price: "", discount_percent: "" }]),
    ).toEqual({
      subtotal: "0.00",
      discount_total: "0.00",
      taxable_value: "0.00",
    });
    expect(estimateLines([]).taxable_value).toBe("0.00");
  });

  it("estimates live exclusive and inclusive invoice totals", () => {
    expect(
      estimateSalesAmounts([
        {
          quantity: "2",
          unit_price: "100.00",
          discount_percent: "10",
          tax_rate: "18",
        },
      ]),
    ).toEqual({
      subtotal: "200.00",
      discount_total: "20.00",
      taxable_value: "180.00",
      tax_total: "32.40",
      grand_total: "212.40",
    });
    expect(
      estimateSalesAmounts([
        {
          quantity: "1",
          unit_price: "16500.00",
          discount_percent: "0",
          tax_rate: "18",
          tax_inclusive: true,
        },
      ]),
    ).toEqual({
      subtotal: "16500.00",
      discount_total: "0.00",
      taxable_value: "13983.05",
      tax_total: "2516.95",
      grand_total: "16500.00",
    });
    expect(
      estimateSalesAmounts([
        {
          quantity: "invalid",
          unit_price: "100.00",
          discount_percent: "0",
        },
      ]),
    ).toBeNull();
  });

  it.each([
    ["sales_quote", "QUOTATION"],
    ["sales_proforma", "PROFORMA INVOICE"],
    ["sales_order", "Sales order"],
    ["delivery_challan", "Delivery challan"],
    ["sales_invoice", "TAX INVOICE"],
    ["sales_return", "Sales return"],
    ["sales_credit_note", "Sales credit note"],
    ["unexpected", "unexpected"],
  ])("labels %s", (type, label) => {
    expect(documentTypeLabel(type)).toBe(label);
  });

  it.each([
    ["sales_quote", ["sales_order"]],
    ["sales_order", ["sales_invoice"]],
    ["delivery_challan", ["sales_invoice"]],
    ["sales_invoice", []],
    ["sales_return", []],
    ["sales_credit_note", []],
    ["unknown", []],
  ])("allows the expected conversions from %s", (type, targets) => {
    expect(allowedConversionTargets(type)).toEqual(targets);
  });

  it("validates the allowed idempotency key alphabet and length", () => {
    expect(validateIdempotencyKey("Ab12._:-key")).toBe(true);
    expect(validateIdempotencyKey("a".repeat(8))).toBe(true);
    expect(validateIdempotencyKey("a".repeat(100))).toBe(true);
    expect(validateIdempotencyKey("short")).toBe(false);
    expect(validateIdempotencyKey("a".repeat(101))).toBe(false);
    expect(validateIdempotencyKey("unsafe key")).toBe(false);
  });
});

describe("real sales data source", () => {
  it("distinguishes issued and approval-pending issue responses by HTTP status", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      data: {
        ...sampleDocument,
        status: "issued",
        document_number: "INV-1TC/2026-27/065",
      },
    });
    await expect(source.issue("C-7", "doc-1")).resolves.toMatchObject({
      responseStatus: 200,
      document: {
        status: "issued",
        document_number: "INV-1TC/2026-27/065",
      },
    });

    respond(202, {
      data: {
        ...sampleDocument,
        approval_status: "pending",
      },
      approval: { id: 12, status: "pending" },
    });
    await expect(source.issue("C-7", "doc-1")).resolves.toMatchObject({
      responseStatus: 202,
      document: { status: "draft", approval_status: "pending" },
      approval: { id: "12", status: "pending" },
    });
  });

  it("sends an optional warehouse fallback when issuing and parses the saved warehouse", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      data: {
        ...sampleDocument,
        status: "issued",
        document_number: "INV-1TC/2026-27/065",
        warehouse_id: "wh-1",
        warehouse: { id: "wh-1", name: "Main warehouse" },
      },
    });

    await expect(source.issue("C-7", "doc-1", "wh-1")).resolves.toMatchObject({
      responseStatus: 200,
      document: {
        warehouse_id: "wh-1",
        warehouse: { id: "wh-1", name: "Main warehouse" },
      },
    });
    const [, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(init.body))).toEqual({ warehouse_id: "wh-1" });
  });

  it("rejects malformed or contradictory issue response contracts", async () => {
    const source = new RealSalesDataSource();
    respond(200, { data: sampleDocument });
    await expect(source.issue("C-7", "doc-1")).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    });
  });
  it("normalizes the backend sales document resource returned after creation", async () => {
    const source = new RealSalesDataSource();
    respond(201, {
      data: {
        ...sampleDocument,
        id: 8,
        copy_label: "ORIGINAL FOR RECIPIENT",
        financial_year_id: 1,
        party_id: 9,
        document_date: "2026-11-24T00:00:00.000000Z",
        due_date: "2026-12-12T00:00:00.000000Z",
        source_document: null,
        totals: undefined,
        subtotal: "1000.00",
        cgst_total: "0.00",
        sgst_total: "0.00",
        igst_total: "0.00",
        cess_total: "0.00",
        tds_rate_id: 17,
        tds_rate: "2.00",
        tds_total: "20.00",
        paid_amount: "0.00",
        tds_adjusted_amount: "0.00",
        balance: "980.00",
        payment_status: null,
        grand_total: "980.00",
        lines: [
          {
            id: 8,
            item_name: "Service",
            hsn_sac_code: "998313",
            description: "Service",
            quantity: "1.000",
            unit_price: "1000.00",
            taxable_amount: "1000.00",
            tax_rate: "18.00",
            line_total: "1000.00",
            cgst_amount: "90.00",
            sgst_amount: "90.00",
            igst_amount: "0.00",
          },
        ],
      },
      idempotent_replay: false,
    });

    await expect(
      source.create(
        "C-7",
        {
          financial_year_id: "1",
          document_type: "sales_invoice",
          document_date: "2026-11-24",
          copy_label: "ORIGINAL FOR RECIPIENT",
          party_id: "9",
          place_of_supply: "27",
          supply_category: "domestic",
          tds_rate_id: "17",
          lines: [
            {
              item_name: "Service",
              hsn_sac_code: "998313",
              quantity: "1.000",
              unit_price: "1000.00",
              tax_rate_id: "3",
              tax_inclusive: true,
            },
          ],
        },
        "create-key-1",
      ),
    ).resolves.toMatchObject({
      id: "8",
      copy_label: "ORIGINAL FOR RECIPIENT",
      financial_year_id: "1",
      party_id: "9",
      document_date: "2026-11-24",
      due_date: "2026-12-12",
      source_document: null,
      totals: {
        subtotal: "1000.00",
        cgst_amount: "0.00",
        tds_amount: "20.00",
        grand_total: "980.00",
        total: "980.00",
      },
      tds_rate_id: "17",
      tds_rate: "2.00",
      tds_total: "20.00",
      paid_amount: "0.00",
      tds_adjusted_amount: "0.00",
      balance: "980.00",
      payment_status: null,
      lines: [
        {
          id: "8",
          item_name: "Service",
          hsn_sac_code: "998313",
          taxable_value: "1000.00",
          tax_rate: "18.00",
        },
      ],
    });
    const [createUrl, createInit] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(createUrl).pathname).toBe("/api/v1/sales/documents");
    const createBody = JSON.parse(String(createInit.body)) as Record<
      string,
      unknown
    >;
    expect(createBody).toHaveProperty("tds_rate_id", "17");
    expect(createBody).not.toHaveProperty("tds_total");
    expect(createBody).not.toHaveProperty("tds_adjusted_amount");
  });

  it("requests a server-only TDS preview without creating an invoice", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      data: {
        tds_rate_id: 17,
        tds_rate: {
          id: 17,
          name: "Senior citizens",
          section_code: "194P",
          rate: "10.00",
          apply_on: "taxable_value",
        },
        tds_base_amount: "1000.00",
        tds_total: "100.00",
        grand_total: "900.00",
      },
    });

    await expect(
      source.previewTds("C-7", {
        document_date: "2026-12-11",
        tds_rate_id: "17",
        supply_category: "domestic",
        lines: [
          {
            item_name: "Consulting service",
            quantity: "1.000",
            unit_price: "1000.00",
          },
        ],
        addons: [],
      }),
    ).resolves.toMatchObject({
      tds_rate_id: "17",
      tds_base_amount: "1000.00",
      tds_total: "100.00",
      grand_total: "900.00",
      tds_rate: {
        section_code: "194P",
        apply_on: "taxable_value",
      },
    });

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe("/api/v1/sales/tds-preview");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
    expect(JSON.parse(String(init.body))).toEqual({
      document_date: "2026-12-11",
      tds_rate_id: "17",
      supply_category: "domestic",
      lines: [
        {
          item_name: "Consulting service",
          quantity: "1.000",
          unit_price: "1000.00",
        },
      ],
      addons: [],
    });
  });

  it("requests TCS preview with only the invoice date, rate ID, and lines", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      data: {
        tcs_apply_on: "net",
        tcs_base_amount: "1000.00",
        tcs_total: "10.00",
        grand_total: "1010.00",
        balance: "1010.00",
      },
    });

    await expect(
      source.previewTcs("C-7", {
        document_date: "2026-12-11",
        tcs_rate_id: "tcs-206c",
        lines: [
          {
            item_name: "Consulting service",
            quantity: "1.000",
            unit_price: "1000.00",
          },
        ],
      }),
    ).resolves.toEqual({
      tcs_apply_on: "net",
      tcs_base_amount: "1000.00",
      tcs_total: "10.00",
      grand_total: "1010.00",
      balance: "1010.00",
    });

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe("/api/v1/sales/tcs-preview");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
    expect(JSON.parse(String(init.body))).toEqual({
      document_date: "2026-12-11",
      tcs_rate_id: "tcs-206c",
      lines: [
        {
          item_name: "Consulting service",
          quantity: "1.000",
          unit_price: "1000.00",
        },
      ],
    });
  });

  it("sends list filters, company/auth headers, and accepts both cursor envelopes", async () => {
    const payload = {
      data: [sampleDocument],
      next_cursor: "next",
      prev_cursor: null,
    };
    respond(200, payload);
    const source = new RealSalesDataSource();
    const result = await source.list("C-7", {
      document_type: "sales_invoice",
      status: "issued",
      party_id: "party-1",
      from_date: "2026-11-01",
      to_date: "2026-11-30",
      per_page: 10,
      cursor: "cursor-1",
    });
    expect(result.data).toHaveLength(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe("/api/v1/sales/documents");
    expect(Object.fromEntries(parsedUrl(url).searchParams)).toEqual({
      document_type: "sales_invoice",
      status: "issued",
      party_id: "party-1",
      from_date: "2026-11-01",
      to_date: "2026-11-30",
      per_page: "10",
      cursor: "cursor-1",
    });
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
    respond(200, {
      data: [sampleDocument],
      next: "next-2",
      previous: "prev-2",
    });
    await expect(source.list("C-7", {})).resolves.toMatchObject({
      next: "next-2",
      previous: "prev-2",
    });
    const [sparseUrl] = vi.mocked(fetch).mock.calls[0] as [RequestInfo | URL];
    expect(parsedUrl(sparseUrl).searchParams.get("per_page")).toBe("25");
    expect(parsedUrl(sparseUrl).searchParams.has("cursor")).toBe(false);
    respond(200, {
      data: { data: [sampleDocument], next_cursor: null, prev_cursor: null },
    });
    await expect(source.list("C-7", {})).resolves.toMatchObject({
      data: [expect.objectContaining({ id: "doc-1" })],
    });
  });

  it("requests dashboard invoice statuses from the invoice endpoint", async () => {
    respond(200, {
      data: [sampleDocument],
      next_cursor: "next",
      prev_cursor: null,
    });
    const result = await new RealSalesDataSource().list("C-7", {
      document_type: "sales_invoice",
      status: "paid",
      per_page: 10,
      cursor: "cursor-1",
    });

    expect(result.data).toHaveLength(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe("/api/v1/invoices");
    expect(Object.fromEntries(parsedUrl(url).searchParams)).toEqual({
      status: "paid",
      per_page: "10",
      cursor: "cursor-1",
    });
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
    expect(result.next_cursor).toBe("next");
  });

  it("covers bare and wrapped detail plus all document mutations and payload headers", async () => {
    const source = new RealSalesDataSource();
    respond(200, sampleDocument);
    await expect(source.get("C-7", "a/b")).resolves.toMatchObject({
      id: "doc-1",
    });
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain(
      "/api/v1/sales/documents/a%2Fb",
    );

    respond(200, {
      data: {
        id: 12,
        company_id: 2,
        financial_year_id: 1,
        branch_id: null,
        party_id: 10,
        warehouse_id: null,
        source_document_id: null,
        journal_entry_id: null,
        direction: "sales",
        document_type: "sales_invoice",
        copy_label: "ORIGINAL FOR RECIPIENT",
        document_number: null,
        document_date: "2026-06-05T00:00:00.000000Z",
        due_date: "2026-06-15T00:00:00.000000Z",
        status: "draft",
        approval_status: "not_requested",
        place_of_supply: "22",
        supply_category: "domestic",
        subtotal: "13983.05",
        discount_total: null,
        taxable_value: "13983.05",
        cgst_total: "1258.47",
        sgst_total: "1258.48",
        igst_total: "0.00",
        cess_total: null,
        tds_total: null,
        tcs_total: null,
        round_off: null,
        grand_total: "16500.00",
        paid_amount: "0.00",
        balance: "16500.00",
        payment_mode: null,
        paid_on: null,
        party: {
          display_name: "Gitanjali Enterprises",
          gstin: "22AAACG1234A1Z5",
          email: "accounts@gitanjali.example",
          state_code: "22",
        },
        lines: [
          {
            line_number: 1,
            product_variant_id: null,
            item_name: "Monthly Retainer",
            description: "June 2026",
            hsn_sac_code: "998313",
            quantity: "1.000",
            unit_price: "16500.00",
            discount_percent: "0.00",
            taxable_amount: "13983.05",
            tax_rate: "18.00",
            cgst_amount: "1258.47",
            sgst_amount: "1258.48",
            igst_amount: "0.00",
            cess_amount: null,
            line_total: "16500.00",
            variant: null,
          },
        ],
      },
    });
    await expect(source.get("C-7", "12")).resolves.toMatchObject({
      id: "12",
      document_type: "sales_invoice",
      status: "draft",
      document_date: "2026-06-05",
      due_date: "2026-06-15",
      totals: {
        subtotal: "13983.05",
        cgst_amount: "1258.47",
        grand_total: "16500.00",
      },
      lines: [
        {
          item_name: "Monthly Retainer",
          taxable_value: "13983.05",
          cess_amount: null,
        },
      ],
    });

    const createInput = {
      financial_year_id: "fy-1",
      document_type: "sales_invoice" as const,
      document_date: "2026-11-23",
      copy_label: "ORIGINAL FOR RECIPIENT",
      party_id: "party-1",
      place_of_supply: "27",
      supply_category: "domestic" as const,
      lines: [
        {
          item_name: "Service",
          hsn_sac_code: "998313",
          quantity: "1.250",
          unit_price: "100.00",
          tax_rate_id: "tax-1",
          tax_inclusive: true,
        },
      ],
    };
    const documentResponse = { data: sampleDocument };
    const mutations: Array<{
      run: () => Promise<unknown>;
      method: string;
      path: string;
      body?: unknown;
      idempotencyKey?: string;
    }> = [
      {
        run: () => source.create("C-7", createInput, "create-key-1"),
        method: "POST",
        path: "/api/v1/sales/documents",
        body: createInput,
        idempotencyKey: "create-key-1",
      },
      {
        run: () => source.update("C-7", "doc-1", { notes: "updated" }),
        method: "PUT",
        path: "/api/v1/sales/documents/doc-1",
        body: { notes: "updated" },
      },
      {
        run: () => source.issue("C-7", "doc-1"),
        method: "POST",
        path: "/api/v1/sales/documents/doc-1/issue",
      },
      {
        run: () =>
          source.convert(
            "C-7",
            "doc-1",
            { document_type: "sales_return" },
            "convert-key-1",
          ),
        method: "POST",
        path: "/api/v1/sales/documents/doc-1/convert",
        body: { document_type: "sales_return" },
        idempotencyKey: "convert-key-1",
      },
      {
        run: () => source.cancel("C-7", "doc-1"),
        method: "POST",
        path: "/api/v1/sales/documents/doc-1/cancel",
      },
    ];
    for (const mutation of mutations) {
      respond(
        200,
        mutation.path.endsWith("/issue")
          ? {
              data: {
                ...sampleDocument,
                status: "issued",
                document_number: "INV-1TC/2026-27/065",
              },
            }
          : mutation.path.endsWith("/cancel")
            ? {
                data: {
                  ...sampleDocument,
                  status: "cancelled",
                },
              }
            : documentResponse,
      );
      await mutation.run();
      const [url, init] = vi.mocked(fetch).mock.calls[0] as [
        RequestInfo | URL,
        RequestInit,
      ];
      expect(String(url)).toContain(mutation.path);
      expect(init.method).toBe(mutation.method);
      expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
      expect(new Headers(init.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
      if (mutation.body) {
        expect(new Headers(init.headers).get("Content-Type")).toBe(
          "application/json",
        );
        expect(JSON.parse(String(init.body))).toEqual(mutation.body);
      }
      if (mutation.idempotencyKey) {
        expect(new Headers(init.headers).get("Idempotency-Key")).toBe(
          mutation.idempotencyKey,
        );
      }
    }

    respond(204, undefined);
    await expect(source.deleteDraft("C-7", "doc-1")).resolves.toBeUndefined();
    expect((vi.mocked(fetch).mock.calls[0][1] as RequestInit).method).toBe(
      "DELETE",
    );
  });

  it("loads open years, warehouses, variants, shares and authenticated PDF blobs", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      data: [
        { id: "fy-closed", name: "2025-26", status: "closed" },
        { id: "fy-1", name: "2026-27", status: "open" },
      ],
    });
    await expect(source.listOpenFinancialYears("C-7")).resolves.toMatchObject([
      { id: "fy-1" },
    ]);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      "/api/v1/financial-years?status=open",
    );
    respond(200, [{ id: "wh-1", name: "Main" }]);
    await expect(source.listWarehouses("C-7")).resolves.toMatchObject([
      { id: "wh-1" },
    ]);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      "/api/v1/warehouses?is_active=true&per_page=100",
    );
    respond(200, [{ id: "fy-2", name: "2027-28", status: "open" }]);
    await expect(source.listOpenFinancialYears("C-7")).resolves.toMatchObject([
      { id: "fy-2" },
    ]);
    respond(200, { data: [{ id: "wh-2", name: "Secondary" }] });
    await expect(source.listWarehouses("C-7")).resolves.toMatchObject([
      { id: "wh-2" },
    ]);
    respond(200, [{ id: "v-2", name: "Service", type: "service" }]);
    await expect(
      source.listVariants("C-7", "product-123"),
    ).resolves.toMatchObject([{ id: "v-2", product_id: "product-123" }]);
    respond(200, { data: [{ id: "v-1", name: "Item", type: "product" }] });
    await expect(
      source.listVariants("C-7", "product-123"),
    ).resolves.toMatchObject([{ id: "v-1", product_id: "product-123" }]);
    const [variantUrl] = vi.mocked(fetch).mock.calls[0] as [RequestInfo | URL];
    expect(parsedUrl(variantUrl).pathname).toBe(
      "/api/v1/products/product-123/variants",
    );
    expect(Object.fromEntries(parsedUrl(variantUrl).searchParams)).toEqual({});
    respond(200, {
      data: [{ id: "share-1", status: "queued" }],
      next_cursor: "next",
    });
    await expect(
      source.shares("C-7", "doc-1", "share-cursor"),
    ).resolves.toMatchObject({ next_cursor: "next" });
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain(
      "?per_page=25&cursor=share-cursor",
    );
    respond(200, {
      data: { data: [{ id: "share-2", status: "sent" }], next_cursor: null },
    });
    await expect(source.shares("C-7", "doc-1")).resolves.toMatchObject({
      data: [{ id: "share-2" }],
    });
    respond(200, undefined, { "content-type": "application/pdf" });
    await expect(source.downloadPdf("C-7", "doc-1")).resolves.toMatchObject({
      type: "application/pdf",
    });
    const [pdfUrl, pdfInit] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(String(pdfUrl)).toContain("/api/v1/sales/documents/doc-1/pdf");
    expect(new Headers(pdfInit.headers).get("X-Company-ID")).toBe("C-7");
    expect(new Headers(pdfInit.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    respond(403, { message: "PDF forbidden" });
    await expect(source.downloadPdf("C-7", "doc-1")).rejects.toMatchObject({
      status: 403,
      message: "The PDF could not be downloaded.",
    });
  });

  it.each([
    [
      422,
      {
        message: "Invalid fields",
        errors: { lines: [{ quantity: ["Invalid quantity"] }] },
        request_id: "body-id",
      },
      {},
      "lines.0.quantity",
      "Invalid fields",
      undefined,
    ],
    [
      409,
      { message: "Idempotency conflict" },
      {},
      undefined,
      "Idempotency conflict",
      undefined,
    ],
    [403, { message: "Forbidden" }, {}, undefined, "Forbidden", undefined],
    [
      429,
      { message: "Slow down" },
      { "retry-after": "9" },
      undefined,
      "Slow down",
      9,
    ],
  ])(
    "surfaces API status %s, dotted errors, request ID, and Retry-After",
    async (
      status,
      body,
      extraHeaders,
      errorField,
      message,
      retryAfterSeconds,
    ) => {
      respond(status, body, {
        "content-type": "application/json",
        "x-request-id": "header-id",
        ...extraHeaders,
      });
      await expect(
        new RealSalesDataSource().get("C-7", "doc-1"),
      ).rejects.toMatchObject({
        status,
        message,
        requestId: "header-id",
        ...(errorField
          ? { errors: { [errorField]: ["Invalid quantity"] } }
          : {}),
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      });
    },
  );

  it("uses body request ID when the response header is absent", async () => {
    respond(403, { message: "Forbidden", request_id: "body-id" });
    await expect(
      new RealSalesDataSource().get("C-7", "doc-1"),
    ).rejects.toMatchObject({ requestId: "body-id" });
  });

  it("rejects malformed document, list, reference, variant, and share responses", async () => {
    const source = new RealSalesDataSource();
    respond(200, { data: { id: "bad" } });
    await expect(source.get("C-7", "bad")).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    });
    respond(200, { data: [{ id: "bad" }] });
    await expect(source.list("C-7", {})).rejects.toMatchObject({
      kind: "contract",
    });
    respond(200, { data: [{ name: "missing id" }] });
    await expect(source.listOpenFinancialYears("C-7")).rejects.toMatchObject({
      kind: "contract",
    });
    respond(200, { data: [{ id: "wh" }] });
    await expect(source.listWarehouses("C-7")).rejects.toMatchObject({
      kind: "contract",
    });
    respond(200, { data: [{ id: "v" }] });
    await expect(
      source.listVariants("C-7", "product-123"),
    ).rejects.toMatchObject({ kind: "contract" });
    respond(200, { data: [{ id: "share", status: "unknown" }] });
    await expect(source.shares("C-7", "doc-1")).rejects.toMatchObject({
      kind: "contract",
    });
  });

  it("aborts an in-flight company-scoped read when the company context changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const controller = new AbortController();
    const pending = new RealSalesDataSource().list(
      "C-7",
      {},
      controller.signal,
    );
    const result = expect(pending).rejects.toMatchObject({ kind: "aborted" });
    controller.abort();
    await result;
    const [, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(init.signal?.aborted).toBe(true);
  });

  it("sends selected conversion lines and accepts bare or wrapped drafts", async () => {
    const source = new RealSalesDataSource();
    const body = {
      document_type: "sales_return",
      document_date: "2026-11-24",
      lines: [{ variant_id: "variant-1", quantity: "1.250" }],
    };
    respond(201, {
      id: "return-1",
      document_type: "sales_return",
      status: "draft",
      document_date: "2026-11-24",
      party_id: "party-1",
      lines: [],
    });
    await expect(
      source.convert("C-7", "invoice-1", body, "convert-key-1"),
    ).resolves.toMatchObject({ id: "return-1", status: "draft" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe(
      "/api/v1/sales/documents/invoice-1/convert",
    );
    expect(JSON.parse(String(init.body))).toEqual(body);
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("X-Company-ID")).toBe("C-7");
    expect(headers.get("Idempotency-Key")).toBe("convert-key-1");

    respond(201, { data: { ...sampleDocument, status: "draft" } });
    await expect(
      source.convert(
        "C-7",
        "quote-1",
        { document_type: "sales_order" },
        "convert-key-2",
      ),
    ).resolves.toMatchObject({ status: "draft" });
    expect(
      JSON.parse(
        String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body),
      ),
    ).toEqual({ document_type: "sales_order" });
  });

  it("cancels without an idempotency key and accepts a bare document", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      ...sampleDocument,
      document_type: "sales_quote",
      status: "cancelled",
    });
    await expect(source.cancel("C-7", "quote-1")).resolves.toMatchObject({
      status: "cancelled",
    });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe(
      "/api/v1/sales/documents/quote-1/cancel",
    );
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("X-Company-ID")).toBe("C-7");
    expect(headers.get("Idempotency-Key")).toBeNull();
    expect(init.body).toBeUndefined();
  });

  it("rejects a cancellation response that leaves the document issued", async () => {
    const source = new RealSalesDataSource();
    respond(200, {
      ...sampleDocument,
      document_type: "sales_invoice",
      status: "issued",
    });

    await expect(source.cancel("C-7", "invoice-1")).rejects.toMatchObject({
      message: "The server did not cancel the document.",
    });
  });

  it.each([
    [
      409,
      { message: "Conversion refused", request_id: "body-id" },
      { status: 409, message: "Conversion refused", requestId: "header-id" },
    ],
    [
      422,
      {
        message: "Invalid quantity",
        errors: { "lines.0.quantity": ["Exceeds remaining quantity"] },
      },
      {
        status: 422,
        errors: { "lines.0.quantity": ["Exceeds remaining quantity"] },
      },
    ],
    [403, { message: "Forbidden" }, { status: 403 }],
    [404, { message: "The source document was not found." }, { status: 404 }],
    [429, { message: "Slow down" }, { status: 429, retryAfterSeconds: 8 }],
  ])("maps conversion HTTP error %s", async (status, body, expected) => {
    respond(status, body, {
      "content-type": "application/json",
      ...(status === 429 ? { "Retry-After": "8" } : {}),
      ...(status === 409 ? { "X-Request-ID": "header-id" } : {}),
    });
    await expect(
      new RealSalesDataSource().convert(
        "C-7",
        "doc-1",
        { document_type: "sales_invoice" },
        "convert-key",
      ),
    ).rejects.toMatchObject(expected);
  });

  it("rejects malformed conversion and cancel responses and aborts conversion", async () => {
    const source = new RealSalesDataSource();
    respond(200, { data: { id: "invalid" } });
    await expect(
      source.convert(
        "C-7",
        "doc-1",
        { document_type: "sales_order" },
        "key-123456",
      ),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
    respond(200, { data: { id: "invalid" } });
    await expect(source.cancel("C-7", "doc-1")).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const pending = source.convert(
      "C-7",
      "doc-1",
      { document_type: "sales_order" },
      "key-abort-123",
    );
    const result = expect(pending).rejects.toMatchObject({ kind: "aborted" });
    abortInFlightRequests();
    await result;
  });

  it("selects mock mode only for development mock configuration", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    expect(isSalesMockMode()).toBe(true);
    await expect(getSalesDataSource()).resolves.toBeInstanceOf(
      MockSalesDataSource,
    );
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    expect(isSalesMockMode()).toBe(false);
    await expect(getSalesDataSource()).resolves.toBeInstanceOf(
      RealSalesDataSource,
    );
    vi.stubEnv("DEV", false);
    await expect(getSalesDataSource()).resolves.toBeInstanceOf(
      RealSalesDataSource,
    );
    vi.stubEnv("DEV", true);
    vi.stubEnv("PROD", true);
    expect(isSalesMockMode()).toBe(false);
  });
});

describe("sales output data source", () => {
  it("posts email with company and idempotency headers and accepts both shapes", async () => {
    const source = new RealSalesDataSource();
    respond(202, {
      data: { id: "share-1", channel: "email", status: "queued" },
    });
    await expect(
      source.email(
        "C-7",
        "doc-1",
        { email: "person@example.com" },
        "send-key-123",
      ),
    ).resolves.toMatchObject({ id: "share-1", status: "queued" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe("/api/v1/sales/documents/doc-1/email");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ email: "person@example.com" }));
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("X-Company-ID")).toBe("C-7");
    expect(headers.get("Idempotency-Key")).toBe("send-key-123");

    respond(202, { id: "share-2", channel: "email", status: "sent" });
    await expect(
      source.email("C-7", "doc-1", {}, "send-key-456"),
    ).resolves.toMatchObject({ id: "share-2", status: "sent" });
  });

  it("maps email 422, 409, 403 and 429 responses", async () => {
    const source = new RealSalesDataSource();
    respond(422, {
      message: "Invalid email",
      errors: { email: ["Enter a valid address"] },
      request_id: "req-422",
    });
    await expect(
      source.email("C-7", "doc-1", { email: "bad" }, "key-422"),
    ).rejects.toMatchObject({
      status: 422,
      errors: { email: ["Enter a valid address"] },
    });
    respond(409, { message: "This send was already queued" });
    await expect(
      source.email("C-7", "doc-1", {}, "key-409"),
    ).rejects.toMatchObject({ status: 409 });
    respond(403, { message: "Email permission denied" });
    await expect(
      source.email("C-7", "doc-1", {}, "key-403"),
    ).rejects.toMatchObject({ status: 403 });
    respond(
      429,
      { message: "Slow down" },
      {
        "content-type": "application/json",
        "Retry-After": "12",
      },
    );
    await expect(
      source.email("C-7", "doc-1", {}, "key-429"),
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 12 });
  });

  it("gets WhatsApp links and accepts wrapped shares", async () => {
    const source = new RealSalesDataSource();
    respond(200, { data: { url: "https://wa.me/919876543210" } });
    await expect(
      source.whatsapp("C-7", "doc-1", "+919876543210"),
    ).resolves.toEqual({ url: "https://wa.me/919876543210" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(parsedUrl(url).pathname).toBe(
      "/api/v1/sales/documents/doc-1/whatsapp-share",
    );
    expect(parsedUrl(url).searchParams.get("phone")).toBe("+919876543210");
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
  });

  it("rejects malformed output responses and aborts on company switch", async () => {
    const source = new RealSalesDataSource();
    respond(200, { unexpected: true });
    await expect(
      source.email("C-7", "doc-1", {}, "key-malformed"),
    ).rejects.toMatchObject({ kind: "contract" });
    respond(200, { unexpected: true });
    await expect(source.whatsapp("C-7", "doc-1")).rejects.toMatchObject({
      kind: "contract",
    });
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.signal?.aborted)
          throw new DOMException("Aborted", "AbortError");
        return new Response(
          JSON.stringify({ url: "https://wa.me/919876543210" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    await expect(
      source.whatsapp("C-7", "doc-1", undefined, controller.signal),
    ).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("mock sales data source", () => {
  it("filters, mutates, returns reference records, and reports missing records", async () => {
    resetSalesMockData();
    const source = new MockSalesDataSource();
    expect(
      (await source.list("C-1", { document_type: "sales_quote" })).data,
    ).toHaveLength(0);
    expect(
      (await source.list("C-1", { document_type: "sales_invoice" })).data,
    ).toHaveLength(1);
    expect(
      (await source.list("C-1", { status: "cancelled" })).data,
    ).toHaveLength(0);
    expect(
      (await source.list("C-1", { status: "issued", party_id: "fake-party-1" }))
        .data,
    ).toHaveLength(1);
    await expect(source.get("C-1", "missing")).rejects.toThrow("404");
    const createBody = {
      financial_year_id: "fy-1",
      document_type: "sales_quote" as const,
      document_date: "2026-11-23",
      party_id: "fake-party-1",
      place_of_supply: "27",
      supply_category: "domestic" as const,
      lines: [
        {
          item_name: "Monthly service",
          quantity: "1.000",
          unit_price: "100.00",
        },
      ],
    };
    const created = await source.create("C-1", createBody);
    expect(created.status).toBe("draft");
    expect(
      (await source.update("C-1", created.id, { notes: "updated" })).notes,
    ).toBe("updated");
    await expect(source.update("C-1", "missing", {})).rejects.toThrow("404");
    const orphan = await source.create("C-1", {
      ...createBody,
      party_id: "missing-party",
      lines: [],
    });
    expect(orphan.party).toBeUndefined();
    expect((await source.issue("C-1", created.id)).document.status).toBe(
      "issued",
    );
    await expect(source.issue("C-1", "missing")).rejects.toThrow("404");
    expect(
      (
        await source.convert("C-1", created.id, {
          document_type: "sales_order",
        })
      ).document_type,
    ).toBe("sales_order");
    expect((await source.cancel("C-1", created.id)).status).toBe("cancelled");
    await expect(source.cancel("C-1", "missing")).rejects.toMatchObject({
      status: 404,
    });
    await source.deleteDraft("C-1", created.id);
    expect((await source.listOpenFinancialYears())[0].status).toBe("open");
    expect((await source.listWarehouses())[0].name).toContain("warehouse");
    expect(
      (await source.listVariants("C-7", "fake-item-3")).some(
        (variant) => variant.tracking_mode === "batch",
      ),
    ).toBe(true);
    expect((await source.downloadPdf()).type).toBe("application/pdf");
    expect((await source.shares()).data).toEqual([]);
    resetSalesMockData();
    expect((await source.list("C-1", {})).data).toHaveLength(1);
  });
});
