import { describe, expect, it } from "vitest";
import {
  formatFinanceDateTime,
  formatFinanceTableDate,
} from "../shared/lib/dateTime";

describe("formatFinanceDateTime", () => {
  it("formats server timestamps in India Standard Time", () => {
    expect(formatFinanceDateTime("2026-11-19T09:11:45.000Z")).toBe(
      "19 Nov 2026, 2:41 pm IST",
    );
  });

  describe("formatFinanceTableDate", () => {
    it("uses a zero-padded day and hyphenated abbreviated month", () => {
      expect(formatFinanceTableDate("2026-02-07")).toBe("07-Feb-2026");
      expect(formatFinanceTableDate("2024-02-29T00:00:00")).toBe("29-Feb-2024");
    });

    it("returns a dash for missing values and preserves invalid date strings", () => {
      expect(formatFinanceTableDate(null)).toBe("—");
      expect(formatFinanceTableDate("2023-02-29")).toBe("2023-02-29");
    });
  });

  it("returns null for invalid server timestamps", () => {
    expect(formatFinanceDateTime("not-a-date")).toBeNull();
  });
});
