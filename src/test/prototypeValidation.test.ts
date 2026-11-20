import { describe, expect, it } from "vitest";
import {
  getReceiptAllocationSummary,
  validateInvoiceAmount,
} from "../features/prototypes/prototypeValidation";

describe("prototype finance validation", () => {
  it.each(["0", "0.001", "-1.00"])(
    "rejects a non-positive invoice amount %s after rounding",
    (amount) => {
      expect(validateInvoiceAmount(amount)).toBe(
        "Invoice amount must be greater than zero.",
      );
    },
  );

  it.each(["", "1.2.3", "Infinity"])(
    "rejects a malformed invoice amount %s",
    (amount) => {
      expect(validateInvoiceAmount(amount)).toBe(
        "Enter a valid invoice amount.",
      );
    },
  );

  it("accepts a positive invoice amount", () => {
    expect(validateInvoiceAmount("0.01")).toBeUndefined();
  });

  it.each(["0", "-1.00"])(
    "rejects a non-positive receipt amount %s",
    (amount) => {
      expect(getReceiptAllocationSummary(amount, ["0.00"])).toEqual({
        total: "0.00",
        error: "Receipt amount must be greater than zero.",
      });
    },
  );

  it("rejects negative allocations", () => {
    expect(getReceiptAllocationSummary("10.00", ["-0.01"])).toEqual({
      total: "0.00",
      error: "Allocations cannot be negative.",
    });
  });

  it("rejects malformed receipt or allocation amounts", () => {
    expect(getReceiptAllocationSummary("bad", [])).toEqual({
      total: "0.00",
      error: "Enter valid rupee amounts.",
    });
    expect(getReceiptAllocationSummary("10.00", ["bad"])).toEqual({
      total: "0.00",
      error: "Enter valid rupee amounts.",
    });
  });

  it("returns zero for no allocations and accepts exact allocation", () => {
    expect(getReceiptAllocationSummary("10.00", [])).toEqual({
      total: "0.00",
    });
    expect(getReceiptAllocationSummary("10.00", ["4.25", "5.75"])).toEqual({
      total: "10.00",
    });
  });

  it("rejects allocations above the receipt amount", () => {
    expect(getReceiptAllocationSummary("10.00", ["10.01"])).toEqual({
      total: "10.01",
      error: "Allocations cannot exceed the receipt amount.",
    });
  });
});
