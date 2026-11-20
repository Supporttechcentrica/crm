import { describe, expect, it } from "vitest";
import { addMoney, formatIndianRupees } from "../shared/lib/money";
import {
  amountInIndianWords,
  calculateInvoiceLine,
  calculateInvoiceSummary,
  type InvoiceDraft,
  type InvoiceLineDraft,
  validateInvoiceDraft,
} from "../features/prototypes/invoiceModel";

function line(overrides: Partial<InvoiceLineDraft> = {}): InvoiceLineDraft {
  return {
    id: "sample-line-01",
    item: "Sample service",
    hsnSac: "9983",
    quantity: "1",
    rate: "100.00",
    discountPercent: "0",
    taxRate: "18",
    ...overrides,
  };
}

function draft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    customerId: "sample-customer-01",
    invoiceDate: "2026-11-20",
    dueDate: "2026-12-20",
    paymentTerms: "Net 30",
    reference: "",
    notes: "",
    terms: "",
    lines: [line()],
    ...overrides,
  };
}

describe("invoice tax calculations", () => {
  it("uses decimal-safe quantity, rate, discount, and tax arithmetic", () => {
    expect(
      calculateInvoiceLine(
        line({
          quantity: "0.1",
          rate: "0.2",
          discountPercent: "0",
          taxRate: "0",
        }),
      ),
    ).toEqual({
      gross: "0.02",
      discount: "0.00",
      taxable: "0.02",
      tax: "0.00",
      amount: "0.02",
    });
    expect(addMoney("0.1", "0.2")).toBe("0.30");
  });

  it.each([
    ["0", "200.00"],
    ["100", "0.00"],
  ])("handles the %s%% discount edge", (discountPercent, taxable) => {
    expect(
      calculateInvoiceLine(line({ quantity: "2", discountPercent })).taxable,
    ).toBe(taxable);
  });

  it("calculates zero-rated lines without tax", () => {
    expect(
      calculateInvoiceLine(line({ rate: "125.00", taxRate: "0" })).tax,
    ).toBe("0.00");
  });

  it("splits odd-paise intra-state tax with an exact displayed sum", () => {
    const summary = calculateInvoiceSummary(
      [line({ rate: "0.03" })],
      "27",
      "27",
    );
    expect(summary).toMatchObject({
      cgst: "0.01",
      sgst: "0.00",
      igst: "0.00",
      total: "0.00",
      roundOff: "-0.04",
    });
    expect(
      addMoney(
        summary.taxable,
        summary.cgst,
        summary.sgst,
        summary.igst,
        summary.roundOff,
      ),
    ).toBe(summary.total);
  });

  it("switches between intra-state and inter-state taxes", () => {
    const intraState = calculateInvoiceSummary([line()], "27", "27");
    const interState = calculateInvoiceSummary([line()], "27", "29");
    expect(intraState).toMatchObject({
      intraState: true,
      cgst: "9.00",
      sgst: "9.00",
      igst: "0.00",
    });
    expect(interState).toMatchObject({
      intraState: false,
      cgst: "0.00",
      sgst: "0.00",
      igst: "18.00",
    });
  });

  it("rounds invoice totals in both directions and reconciles every part", () => {
    const down = calculateInvoiceSummary(
      [line({ rate: "10.49", taxRate: "0" })],
      "27",
      "27",
    );
    const up = calculateInvoiceSummary(
      [line({ rate: "10.50", taxRate: "0" })],
      "27",
      "27",
    );
    expect(down).toMatchObject({ total: "10.00", roundOff: "-0.49" });
    expect(up).toMatchObject({ total: "11.00", roundOff: "0.50" });
    for (const summary of [down, up]) {
      expect(
        addMoney(
          summary.taxable,
          summary.cgst,
          summary.sgst,
          summary.igst,
          summary.roundOff,
        ),
      ).toBe(summary.total);
    }
  });

  it("handles large lakh and crore amounts without numeric money arithmetic", () => {
    const summary = calculateInvoiceSummary(
      [line({ rate: "12345678.90", taxRate: "0" })],
      "27",
      "29",
    );
    expect(summary.total).toBe("12345679.00");
    expect(formatIndianRupees(summary.total)).toBe("₹ 1,23,45,679.00");
  });
});

describe("Indian invoice amount words", () => {
  it.each([
    ["0.00", "Rupees Zero Only"],
    ["0.01", "Rupees Zero and Paise One Only"],
    ["1.00", "Rupees One Only"],
    ["1.10", "Rupees One and Paise Ten Only"],
    ["100000.00", "Rupees One Lakh Only"],
    [
      "1234567.89",
      "Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Paise Eighty Nine Only",
    ],
    [
      "9999999.99",
      "Rupees Ninety Nine Lakh Ninety Nine Thousand Nine Hundred Ninety Nine and Paise Ninety Nine Only",
    ],
    ["10000000.00", "Rupees One Crore Only"],
    ["100000000.00", "Rupees Ten Crore Only"],
  ])("formats %s as Indian currency words", (amount, expected) => {
    expect(amountInIndianWords(amount)).toBe(expected);
  });
});

describe("invoice draft validation", () => {
  it("accepts a complete invoice draft", () => {
    expect(validateInvoiceDraft(draft())).toEqual({});
  });

  it("requires a customer and at least one line", () => {
    expect(validateInvoiceDraft(draft({ customerId: "", lines: [] }))).toEqual({
      customerId: "Select a customer.",
      lines: "Add at least one line item.",
    });
  });

  it("requires valid dates and prevents a due date before invoice date", () => {
    expect(
      validateInvoiceDraft(draft({ invoiceDate: "2026-02-31" })),
    ).toMatchObject({ invoiceDate: "Enter a valid invoice date." });
    expect(
      validateInvoiceDraft(
        draft({ invoiceDate: "2026-02-10", dueDate: "2026-01-01" }),
      ).dueDate,
    ).toBe("Due date cannot be before the invoice date.");
    expect(validateInvoiceDraft(draft({ dueDate: "not-a-date" })).dueDate).toBe(
      "Enter a valid due date.",
    );
  });

  it.each([
    ["quantity", "0", "Quantity must be greater than zero."],
    ["quantity", "-1", "Quantity must be greater than zero."],
    ["quantity", "1e3", "Enter a valid quantity."],
    ["quantity", ".25", "Enter a valid quantity."],
    ["rate", "-0.01", "Rate cannot be negative."],
    ["rate", "1e3", "Enter a valid rate."],
    ["rate", ".25", "Enter a valid rate."],
    ["discountPercent", "-1", "Discount must be between 0% and 100%."],
    ["discountPercent", "100.01", "Discount must be between 0% and 100%."],
    ["discountPercent", "1e3", "Enter a valid discount percentage."],
    ["taxRate", "7", "Select a sample tax rate."],
  ] as const)("validates %s value %s", (key, value, message) => {
    const errors = validateInvoiceDraft(
      draft({ lines: [line({ [key]: value })] }),
    );
    expect(errors[`lines.0.${key}`]).toBe(message);
  });

  it("requires an item description and rejects negative rates", () => {
    expect(
      validateInvoiceDraft(
        draft({ lines: [line({ item: " ", rate: "-0.01" })] }),
      ),
    ).toMatchObject({
      "lines.0.item": "Enter an item description.",
      "lines.0.rate": "Rate cannot be negative.",
    });
  });
});
