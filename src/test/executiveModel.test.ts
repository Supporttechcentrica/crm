import { describe, expect, it } from "vitest";
import { addMoney } from "../shared/lib/money";
import {
  executivePeriods,
  getExecutivePeriodData,
} from "../features/prototypes/executiveModel";

describe("executive period fixtures", () => {
  it("derives billed sales and collections from their displayed trend rows", () => {
    for (const period of executivePeriods) {
      const data = getExecutivePeriodData(period.value);
      expect(data.billedSales).toBe(
        addMoney(...data.trend.map((row) => row.billedSales)),
      );
      expect(data.collections).toBe(
        addMoney(...data.trend.map((row) => row.collections)),
      );
    }
  });

  it("derives receivables from the displayed top five, including tie values", () => {
    const data = getExecutivePeriodData("month");
    expect(data.customers).toHaveLength(5);
    expect(data.receivables).toBe(
      addMoney(...data.customers.map((customer) => customer.outstanding)),
    );
    expect(
      data.customers
        .filter((customer) => customer.outstanding === "300000.00")
        .map((customer) => customer.name),
    ).toEqual(["Sample Customer A", "Sample Customer C", "Sample Customer D"]);
  });

  it("derives payables from the fixture parts and changes all period data", () => {
    const monthly = getExecutivePeriodData("month");
    const quarterly = getExecutivePeriodData("quarter");
    const financialYear = getExecutivePeriodData("financial-year");

    expect(monthly.payables).toBe("294400.00");
    expect(quarterly.billedSales).not.toBe(monthly.billedSales);
    expect(financialYear.collections).not.toBe(quarterly.collections);
    expect(quarterly.checklist).not.toEqual(monthly.checklist);
  });
});
