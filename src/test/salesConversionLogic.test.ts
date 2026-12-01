import { describe, expect, it } from "vitest";
import {
  buildConversionPayload,
  conversionSourceQuantity,
  validConversionQuantity,
  validSalesConversionTargets,
} from "../features/sales/salesConversionLogic";
import type { SalesDocument } from "../features/sales/salesDataSource";

const source: SalesDocument = {
  id: "invoice-1",
  document_type: "sales_invoice",
  status: "issued",
  document_date: "2026-11-23",
  party_id: "party-1",
  totals: {},
  lines: [
    {
      id: "line-1",
      variant_id: "variant-1",
      variant: { name: "Notebook" },
      quantity: "3.000",
      remaining_quantity: "2.500",
      unit_price: "10.00",
      description: "Notebook line",
      discount_percent: "0",
      tax_rate_id: "tax-1",
      cess_rate_id: "cess-1",
    },
    {
      id: "line-2",
      variant_id: "variant-2",
      quantity: "1.250",
      unit_price: "5.00",
    },
  ],
};

describe("sales conversion logic", () => {
  it.each([
    ["sales_quote", ["sales_order"]],
    ["sales_order", ["sales_invoice"]],
    ["delivery_challan", ["sales_invoice"]],
    ["sales_invoice", ["sales_return", "sales_credit_note"]],
    ["sales_return", []],
    ["sales_credit_note", []],
    ["unknown", []],
  ])("returns allowed targets for %s", (document_type, targets) => {
    expect(
      validSalesConversionTargets(
        { document_type, status: "issued" } as SalesDocument,
        true,
      ),
    ).toEqual(targets);
  });

  it.each([
    [{ document_type: "sales_quote", status: "draft" }, false],
    [{ document_type: "sales_quote", status: "cancelled" }, true],
    [{ document_type: "sales_quote", status: "issued" }, false],
  ])("fails closed for unavailable action state %o", (document, canManage) => {
    expect(
      validSalesConversionTargets(document as SalesDocument, canManage),
    ).toEqual([]);
  });

  it.each([
    ["1", "3", true],
    ["1.125", "1.125", true],
    ["1.126", "1.125", false],
    ["0", "3", false],
    ["0.000", "3", false],
    ["1.0001", "3", false],
    ["-1", "3", false],
    ["1", "bad", false],
  ])("validates quantity %s against %s", (value, maximum, expected) => {
    expect(validConversionQuantity(value, maximum)).toBe(expected);
  });

  it("uses remaining, then returnable, then source quantity as the limit", () => {
    expect(conversionSourceQuantity(source.lines![0])).toBe("2.500");
    expect(
      conversionSourceQuantity({
        variant_id: "v",
        returnable_quantity: "0.750",
        quantity: "4",
      }),
    ).toBe("0.750");
    expect(conversionSourceQuantity({ variant_id: "v", quantity: "4" })).toBe(
      "4",
    );
    expect(conversionSourceQuantity({ variant_id: "v" })).toBe("0");
  });

  it("omits lines when copying all lines and builds selected line conversions", () => {
    const copied = buildConversionPayload({
      target: "sales_invoice",
      documentDate: "2026-11-24",
      dueDate: "2026-12-24",
      reference: "Order-1",
      notes: "Follow-up",
      source,
      selectedQuantities: {},
      chooseLines: false,
    });
    expect(copied).toEqual({
      document_type: "sales_invoice",
      document_date: "2026-11-24",
      due_date: "2026-12-24",
      reference: "Order-1",
      notes: "Follow-up",
    });

    expect(
      buildConversionPayload({
        target: "sales_invoice",
        documentDate: "2026-11-24",
        dueDate: "",
        reference: "",
        notes: "",
        source,
        selectedQuantities: { "line-1": "1.500" },
        chooseLines: true,
      }),
    ).toEqual({
      document_type: "sales_invoice",
      document_date: "2026-11-24",
      lines: [
        {
          variant_id: "variant-1",
          quantity: "1.500",
          unit_price: "10.00",
          description: "Notebook line",
          discount_percent: "0",
          tax_rate_id: "tax-1",
          cess_rate_id: "cess-1",
        },
      ],
    });
  });

  it("builds partial return lines with only variant and string quantity", () => {
    expect(
      buildConversionPayload({
        target: "sales_return",
        documentDate: "2026-11-24",
        dueDate: "",
        reference: "Return-1",
        notes: "",
        source,
        selectedQuantities: { "line-1": "1.125", "line-2": "0" },
        chooseLines: true,
      }),
    ).toEqual({
      document_type: "sales_return",
      document_date: "2026-11-24",
      lines: [{ variant_id: "variant-1", quantity: "1.125" }],
    });
  });

  it("preserves manual item details when selecting quotation lines", () => {
    const manualSource: SalesDocument = {
      ...source,
      lines: [
        {
          id: "manual-line",
          item_name: "Monthly Retainer",
          hsn_sac_code: "998313",
          description: "June support",
          quantity: "2.000",
          unit_price: "100.00",
          discount_percent: "10.00",
        },
      ],
    };

    expect(
      buildConversionPayload({
        target: "sales_order",
        documentDate: "2026-11-24",
        dueDate: "",
        reference: "",
        notes: "",
        source: manualSource,
        selectedQuantities: { "manual-line": "1.000" },
        chooseLines: true,
      }),
    ).toEqual({
      document_type: "sales_order",
      document_date: "2026-11-24",
      lines: [
        {
          item_name: "Monthly Retainer",
          hsn_sac_code: "998313",
          quantity: "1.000",
          unit_price: "100.00",
          tax_inclusive: undefined,
          description: "June support",
          discount_percent: "10.00",
          tax_rate_id: undefined,
          cess_rate_id: undefined,
        },
      ],
    });
  });
});
