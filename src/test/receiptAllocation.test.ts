import { describe, expect, it } from "vitest";
import {
  allocateOldestFirst,
  summarize,
  validateAllocationAmount,
  validateReceiptAmount,
  validateReceiptDraft,
  type ReceiptDraft,
  type ReceiptInvoice,
} from "../features/prototypes/receiptAllocation";

function invoice(
  overrides: Partial<ReceiptInvoice> &
    Pick<ReceiptInvoice, "id" | "number" | "dueDate" | "balance">,
): ReceiptInvoice {
  return {
    customerId: "sample-customer-01",
    invoiceDate: "2026-01-01",
    status: "issued",
    total: overrides.balance,
    ...overrides,
  };
}

function receiptDraft(overrides: Partial<ReceiptDraft> = {}): ReceiptDraft {
  return {
    customerId: "sample-customer-01",
    receiptDate: "2026-11-20",
    paymentMode: "cash",
    reference: "",
    amount: "100.00",
    notes: "",
    ...overrides,
  };
}

describe("receipt allocation arithmetic", () => {
  it("allocates oldest due dates first and breaks ties by invoice number", () => {
    const result = allocateOldestFirst("5.50", [
      invoice({
        id: "later",
        number: "SAMPLE-R-9",
        dueDate: "2026-02-01",
        balance: "3.00",
      }),
      invoice({
        id: "older",
        number: "SAMPLE-R-20",
        dueDate: "2026-01-01",
        balance: "4.00",
      }),
      invoice({
        id: "tie-first",
        number: "SAMPLE-R-2",
        dueDate: "2026-02-01",
        balance: "2.00",
      }),
      invoice({
        id: "draft",
        number: "SAMPLE-R-1",
        dueDate: "2025-01-01",
        balance: "90.00",
        status: "draft",
      }),
      invoice({
        id: "cancelled",
        number: "SAMPLE-R-0",
        dueDate: "2025-01-01",
        balance: "90.00",
        status: "cancelled",
      }),
      invoice({
        id: "settled",
        number: "SAMPLE-R-3",
        dueDate: "2025-01-01",
        balance: "0.00",
      }),
    ]);

    expect(result).toEqual({
      allocations: [
        { invoiceId: "older", amount: "4.00" },
        { invoiceId: "tie-first", amount: "1.50" },
      ],
      advance: "0.00",
    });
  });

  it("caps each allocation and leaves the excess as an advance", () => {
    expect(
      allocateOldestFirst("12.00", [
        invoice({
          id: "first",
          number: "SAMPLE-R-1",
          dueDate: "2026-01-01",
          balance: "4.25",
        }),
        invoice({
          id: "second",
          number: "SAMPLE-R-2",
          dueDate: "2026-01-02",
          balance: "5.75",
        }),
      ]),
    ).toEqual({
      allocations: [
        { invoiceId: "first", amount: "4.25" },
        { invoiceId: "second", amount: "5.75" },
      ],
      advance: "2.00",
    });
  });

  it("handles single-paise balances and lakh/crore-sized receipts exactly", () => {
    expect(
      allocateOldestFirst("0.02", [
        invoice({
          id: "penny",
          number: "SAMPLE-R-PENNY",
          dueDate: "2026-01-01",
          balance: "0.01",
        }),
      ]),
    ).toEqual({
      allocations: [{ invoiceId: "penny", amount: "0.01" }],
      advance: "0.01",
    });
    expect(
      allocateOldestFirst("10000000.00", [
        invoice({
          id: "large",
          number: "SAMPLE-R-LARGE",
          dueDate: "2026-01-01",
          balance: "9999999.99",
        }),
      ]).advance,
    ).toBe("0.01");
  });

  it.each([
    ["100.00", ["40.00", "60.00"], "100.00", "0.00", "exact"],
    ["100.00", ["20.15", "30.00"], "50.15", "49.85", "advance"],
    ["0.02", ["0.01"], "0.01", "0.01", "advance"],
    ["99.99", ["100.00"], "100.00", "-0.01", "over"],
  ] as const)(
    "summarizes received %s and allocations %j",
    (amount, allocations, allocated, unallocated, status) => {
      expect(summarize(amount, [...allocations])).toEqual({
        allocated,
        unallocated,
        status,
      });
    },
  );

  it("rejects zero, malformed, exponent, shorthand, and negative amounts", () => {
    for (const value of ["0", "1e3", ".25", "-1.00", "1.234"]) {
      expect(validateReceiptAmount(value)).toBeTruthy();
      expect(() =>
        allocateOldestFirst(value, [
          invoice({
            id: "one",
            number: "SAMPLE-R-1",
            dueDate: "2026-01-01",
            balance: "1.00",
          }),
        ]),
      ).toThrow(TypeError);
    }

    expect(validateAllocationAmount("1e3", "1000.00")).toBeTruthy();
    expect(validateAllocationAmount(".25", "1.00")).toBeTruthy();
    expect(validateAllocationAmount("-0.01", "1.00")).toBeTruthy();
    expect(validateAllocationAmount("1.01", "1.00")).toBe(
      "Cannot exceed balance of Rs 1.00",
    );
    expect(validateAllocationAmount("1.00", "1.00")).toBeUndefined();
  });
});

describe("receipt form validation", () => {
  it("allows a cash receipt without a reference", () => {
    expect(validateReceiptDraft(receiptDraft(), "2026-11-20")).toEqual({});
  });

  it.each(["upi", "bank_transfer", "cheque"] as const)(
    "requires a reference for %s payments",
    (paymentMode) => {
      expect(
        validateReceiptDraft(receiptDraft({ paymentMode }), "2026-11-20")
          .reference,
      ).toBe("Reference is required for this payment mode.");
    },
  );

  it("rejects a future date, missing customer, and invalid amount", () => {
    expect(
      validateReceiptDraft(
        receiptDraft({
          customerId: "",
          receiptDate: "2026-11-21",
          amount: ".25",
        }),
        "2026-11-20",
      ),
    ).toEqual({
      customerId: "Select a customer.",
      receiptDate: "Receipt date cannot be in the future.",
      amount: "Enter a valid amount using digits and up to two decimals.",
    });
    expect(
      validateReceiptDraft(
        receiptDraft({ receiptDate: "2026-02-30" }),
        "2026-11-20",
      ).receiptDate,
    ).toBe("Enter a valid receipt date.");
  });
});
