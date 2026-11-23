import { describe, expect, it, vi } from "vitest";
import {
  salesCursorSchema,
  salesDocumentSchema,
  salesLineSchema,
} from "../features/sales/salesSchemas";
import {
  allowedConversionTargets,
  createCursorStack,
  estimateLines,
  validateIdempotencyKey,
} from "../features/sales/salesLogic";
import { RealSalesDataSource } from "../features/sales/salesDataSource";
import { MockSalesDataSource, resetSalesMockData } from "../features/sales/salesMockDataSource";

describe("sales schemas and logic", () => {
  it("tolerates bare and wrapped document shapes", () => {
    const bare = {
      id: 1,
      document_type: "sales_invoice",
      status: "draft",
      document_date: "2026-11-23",
      party_id: 2,
      lines: [{ quantity: 1, unit_price: "100.00" }],
      totals: { grand_total: "118.00" },
    };
    expect(salesDocumentSchema.safeParse(bare).success).toBe(true);
    expect(salesCursorSchema.safeParse({ data: [bare], next_cursor: null }).success).toBe(true);
  });

  it("preserves decimal strings and accepts unknown envelope fields", () => {
    const line = salesLineSchema.parse({
      variant_id: 7,
      quantity: "1.250",
      unit_price: 125,
      server_extension: "kept",
    });
    expect(line.variant_id).toBe("7");
    expect(line.quantity).toBe("1.250");
    expect(line.unit_price).toBe("125");
  });

  it("uses cursor stack for previous and next navigation", () => {
    const stack = createCursorStack();
    stack.pushNext("cursor-1");
    stack.pushNext("cursor-2");
    expect(stack.getCursor()).toBe("cursor-2");
    expect(stack.previousCursor()).toBe("cursor-1");
  });

  it("calculates only estimates with line money values", () => {
    expect(estimateLines([
      { variant_id: "1", quantity: "2.000", unit_price: "100.00", discount_percent: "10" },
    ])).toEqual({
      subtotal: "200.00",
      discount_total: "20.00",
      taxable_value: "180.00",
    });
  });

  it.each([
    ["sales_quote", ["sales_order"]],
    ["sales_order", ["sales_invoice"]],
    ["delivery_challan", ["sales_invoice"]],
    ["sales_invoice", ["sales_return", "sales_credit_note"]],
    ["sales_return", []],
  ])("maps conversion targets for %s", (type, targets) => {
    expect(allowedConversionTargets(type)).toEqual(targets);
  });

  it("validates idempotency keys and rejects unsafe values", () => {
    expect(validateIdempotencyKey("Ab12._:-key")).toBe(true);
    expect(validateIdempotencyKey("short")).toBe(false);
    expect(validateIdempotencyKey("invalid key here")).toBe(false);
  });

  it("uses real data-source endpoints for list, detail, and writes", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const document = {
      id: "doc-1",
      document_type: "sales_invoice",
      status: "draft",
      document_date: "2026-11-23",
      party_id: "party-1",
      lines: [],
      totals: { grand_total: "0.00" },
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: document }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));
    const source = new RealSalesDataSource();
    await expect(source.get("C-1", "doc-1")).resolves.toMatchObject({ id: "doc-1" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [document] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));
    await expect(source.list("C-1", { per_page: 25 })).resolves.toMatchObject({ data: [document] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: document }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));
    await expect(source.create("C-1", {
      financial_year_id: "fy-1",
      document_type: "sales_invoice",
      document_date: "2026-11-23",
      party_id: "party-1",
      place_of_supply: "27",
      supply_category: "domestic",
      lines: [{ variant_id: "v-1", quantity: "1.000", unit_price: "100.00" }],
    }, "Ab12._:-key")).resolves.toMatchObject({ id: "doc-1" });
    await expect(source.update("C-1", "doc-1", { notes: "Updated" })).resolves.toMatchObject({ id: "doc-1" });
    await expect(source.issue("C-1", "doc-1")).resolves.toMatchObject({ id: "doc-1" });
    await expect(source.convert("C-1", "doc-1", { document_type: "sales_credit_note" }, "Cd34._:-key")).resolves.toMatchObject({ id: "doc-1" });
    await expect(source.cancel("C-1", "doc-1")).resolves.toMatchObject({ id: "doc-1" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));
    await expect(source.listOpenFinancialYears("C-1")).resolves.toEqual([]);
    await expect(source.listWarehouses("C-1")).resolves.toEqual([]);
    await expect(source.listVariants("C-1", "")).resolves.toEqual([]);
    await expect(source.shares("C-1", "doc-1")).resolves.toMatchObject({ data: [] });
  });

  it("covers mock data-source mutations and reference lookups", async () => {
    resetSalesMockData();
    const source = new MockSalesDataSource();
    const list = await source.list("C-1", { per_page: 25 });
    expect(list.data).toHaveLength(1);
    const document = await source.create("C-1", {
      financial_year_id: "fy-1",
      document_type: "sales_quote",
      document_date: "2026-11-23",
      party_id: "party-1",
      place_of_supply: "27",
      supply_category: "domestic",
      lines: [{ variant_id: "v-1", quantity: "1.000", unit_price: "100.00" }],
    });
    expect(document.status).toBe("draft");
    expect((await source.update("C-1", document.id, { notes: "test" })).notes).toBe("test");
    expect((await source.issue("C-1", document.id)).status).toBe("issued");
    expect((await source.cancel("C-1", document.id)).status).toBe("cancelled");
    expect((await source.convert("C-1", document.id, {
      document_type: "sales_order",
      financial_year_id: "fy-1",
      document_date: "2026-11-23",
      party_id: "party-1",
      place_of_supply: "27",
      supply_category: "domestic",
      lines: [{ variant_id: "v-1", quantity: "1.000", unit_price: "100.00" }],
    })).document_type).toBe("sales_order");
    await source.deleteDraft("C-1", document.id);
    expect((await source.listOpenFinancialYears())[0].status).toBe("open");
    expect((await source.listWarehouses())[0].name).toContain("warehouse");
    expect((await source.listVariants()).some((variant) => variant.tracking_mode === "batch")).toBe(true);
    expect((await source.downloadPdf()).type).toBe("application/pdf");
  });

  it("covers cursor, conversion, and estimate branches", () => {
    const stack = createCursorStack("start");
    stack.pushNext("next");
    expect(stack.previousCursor()).toBe("start");
    expect(estimateLines([])).toEqual({ subtotal: "0.00", discount_total: "0.00", taxable_value: "0.00" });
    expect(allowedConversionTargets("sales_credit_note")).toEqual([]);
    expect(salesDocumentSchema.safeParse({
      id: "doc",
      document_type: "sales_return",
      status: "cancelled",
      document_date: "2026-11-23",
      party_id: "party",
      totals: null,
    }).success).toBe(true);
  });
});
