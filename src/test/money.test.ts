import { describe, expect, it } from "vitest";
import {
  addMoney,
  compareMoney,
  formatIndianCompact,
  formatIndianRupees,
  multiplyMoney,
  percentageOfMoney,
  roundMoney,
  roundMoneyToNearestRupee,
  splitMoneyInHalf,
  subtractMoney,
} from "../shared/lib/money";

describe("money utilities", () => {
  it("adds decimal amounts without binary floating-point drift", () => {
    expect(addMoney("0.1", "0.2")).toBe("0.30");
  });

  it.each([
    ["1.005", "1.01"],
    ["-1.005", "-1.01"],
    ["12.994", "12.99"],
    ["0", "0.00"],
  ])("rounds %s to paise", (input, expected) => {
    expect(roundMoney(input)).toBe(expected);
  });

  it("formats Indian digit grouping and lakh/crore values", () => {
    expect(formatIndianRupees("1234567.89")).toBe("₹ 12,34,567.89");
    expect(formatIndianCompact("1234567.89")).toBe("₹ 12.35L");
    expect(formatIndianCompact("12345678.90")).toBe("₹ 1.23Cr");
    expect(formatIndianCompact("99999.99")).toBe("₹ 99,999.99");
  });

  it("preserves negative values and rounds compact amounts", () => {
    expect(formatIndianRupees("-1234.5")).toBe("-₹ 1,234.50");
    expect(formatIndianCompact("-100000")).toBe("-₹ 1.00L");
  });

  it("multiplies, subtracts, and calculates percentages with decimal strings", () => {
    expect(multiplyMoney("0.1", "0.2")).toBe("0.02");
    expect(multiplyMoney("0.1", "0.3")).toBe("0.03");
    expect(subtractMoney("1.00", "0.30")).toBe("0.70");
    expect(percentageOfMoney("0.10", "50")).toBe("0.05");
    expect(percentageOfMoney("100.00", "18")).toBe("18.00");
    expect(compareMoney("0.001", "0")).toBe(1);
    expect(compareMoney("-0.001", "0")).toBe(-1);
  });

  it("splits odd paise exactly and rounds half-up to the nearest rupee", () => {
    expect(splitMoneyInHalf("0.01")).toEqual({
      first: "0.01",
      second: "0.00",
    });
    expect(roundMoneyToNearestRupee("10.49")).toBe("10.00");
    expect(roundMoneyToNearestRupee("10.50")).toBe("11.00");
    expect(roundMoneyToNearestRupee("-10.50")).toBe("-11.00");
  });

  it.each(["", "1.2.3", "Infinity", "1e3", ".25"])(
    "rejects invalid monetary input %s",
    (input) => {
      expect(() => roundMoney(input)).toThrow(TypeError);
    },
  );
});
