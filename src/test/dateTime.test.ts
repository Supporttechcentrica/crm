import { describe, expect, it } from "vitest";
import { formatFinanceDateTime } from "../shared/lib/dateTime";

describe("formatFinanceDateTime", () => {
  it("formats server timestamps in India Standard Time", () => {
    expect(formatFinanceDateTime("2026-11-19T09:11:45.000Z")).toBe(
      "19 Nov 2026, 2:41 pm IST",
    );
  });

  it("returns null for invalid server timestamps", () => {
    expect(formatFinanceDateTime("not-a-date")).toBeNull();
  });
});
