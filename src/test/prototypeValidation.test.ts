import { describe, expect, it } from "vitest";
import { validateInvoiceAmount } from "../features/prototypes/prototypeValidation";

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
});
