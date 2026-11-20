import { describe, expect, it, vi } from "vitest";
import {
  CompanyScopedCache,
  clearAllCompanyCaches,
} from "../shared/api/companyCache";
import { formatFinanceDateTime } from "../shared/lib/dateTime";
import {
  amountInIndianWords,
  validateInvoiceDraft,
  type InvoiceDraft,
} from "../features/prototypes/invoiceModel";
import {
  summarize,
  validateAllocationAmount,
  validateReceiptAmount,
  validateReceiptDraft,
  type ReceiptDraft,
} from "../features/prototypes/receiptAllocation";

describe("receipt validation edge cases", () => {
  it("distinguishes blank receipts from valid zero-value allocation inputs", () => {
    expect(validateReceiptAmount("")).toBe("Enter the receipt amount.");
    expect(validateAllocationAmount("", "100.00")).toBeUndefined();
    expect(validateAllocationAmount("0.00", "0.00")).toBeUndefined();
  });

  it("rejects malformed calendar strings and unknown payment modes", () => {
    const invalidDraft: ReceiptDraft = {
      customerId: "sample-customer",
      receiptDate: "20/11/2026",
      paymentMode: "invalid" as ReceiptDraft["paymentMode"],
      reference: "",
      amount: "100.00",
      notes: "",
    };

    expect(validateReceiptDraft(invalidDraft, "2026-11-20")).toEqual({
      receiptDate: "Enter a valid receipt date.",
      paymentMode: "Select a valid payment mode.",
      reference: "Reference is required for this payment mode.",
    });
  });

  it("rejects invalid receipt totals and malformed or negative allocations", () => {
    expect(() => summarize("0.00", [])).toThrow(
      "Receipt amount must be greater than zero.",
    );
    expect(() => summarize("10.00", ["not-money"])).toThrow(
      "Allocations must be non-negative decimal amounts.",
    );
    expect(() => summarize("10.00", ["-0.01"])).toThrow(
      "Allocations must be non-negative decimal amounts.",
    );
  });
});

describe("invoice words and date edge cases", () => {
  it("formats negative amounts and values beyond the named Indian groups", () => {
    expect(amountInIndianWords("-1.10")).toBe(
      "Minus Rupees One and Paise Ten Only",
    );
    expect(amountInIndianWords("10000000000000.00")).toBe(
      "Rupees One 10^13 Only",
    );
  });

  it("rejects non-ISO date strings without changing valid drafts", () => {
    const draft: InvoiceDraft = {
      customerId: "sample-customer",
      invoiceDate: "20/11/2026",
      dueDate: "2026-12-20",
      paymentTerms: "Net 30",
      reference: "",
      notes: "",
      terms: "",
      lines: [],
    };
    expect(validateInvoiceDraft(draft)).toMatchObject({
      invoiceDate: "Enter a valid invoice date.",
      lines: "Add at least one line item.",
    });
  });

  it("formats timestamps across the UTC-to-IST date boundary", () => {
    expect(formatFinanceDateTime("2026-11-18T19:00:00.000Z")).toBe(
      "19 Nov 2026, 12:30 am IST",
    );
    expect(formatFinanceDateTime("2026-11-19T18:29:00.000Z")).toBe(
      "19 Nov 2026, 11:59 pm IST",
    );
  });

  it("uses an empty display component when a formatter part is absent", () => {
    const formatToParts = vi
      .spyOn(Intl.DateTimeFormat.prototype, "formatToParts")
      .mockReturnValue([
        { type: "day", value: "19" },
        { type: "month", value: "Nov" },
        { type: "year", value: "2026" },
        { type: "hour", value: "2" },
        { type: "minute", value: "41" },
      ]);

    expect(formatFinanceDateTime("2026-11-19T09:11:45.000Z")).toBe(
      "19 Nov 2026, 2:41  IST",
    );
    formatToParts.mockRestore();
  });
});

describe("company cache lifecycle", () => {
  it("preserves same-company values and clears every registered cache", () => {
    const first = new CompanyScopedCache("company-a");
    const second = new CompanyScopedCache("company-b");
    first.set("company-a", "invoices", ["A"]);
    second.set("company-b", "invoices", ["B"]);

    first.switchTo("company-a");
    expect(first.get<string[]>("company-a", "invoices")).toEqual(["A"]);
    clearAllCompanyCaches();

    expect(first.isActive("company-a")).toBe(false);
    expect(second.isActive("company-b")).toBe(false);
    expect(first.get("company-a", "invoices")).toBeUndefined();
    expect(second.get("company-b", "invoices")).toBeUndefined();
  });
});
