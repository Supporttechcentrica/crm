import { describe, expect, it } from "vitest";
import type { DashboardSummary } from "../shell/dashboardSummaryDataSource";
import { buildReadout, evaluateInsights } from "./insightRules";
import {
  buildAging,
  buildCustomers,
  buildDelta,
  buildFilters,
  buildInsightsModel,
  readComparison,
  validateCustomRange,
  type FilterAnchor,
} from "./insightsModel";

/* ---- fixtures ------------------------------------------------------ */

const off = (reason = "not_supported") => ({
  available: false,
  value: null,
  reason,
});
const on = (value: unknown) => ({ available: true, value });

const METRIC_KEYS = [
  "billed_sales",
  "tax_collected",
  "total_invoiced",
  "collections",
  "customer_advances",
  "customer_credits",
  "receivables",
  "payables",
  "overdue_receivables",
  "receivables_no_due_date",
  "cash_position",
  "estimated_gst_liability",
  "draft_invoices",
  "receivables_aging",
  "payables_aging",
  "revenue_trend",
  "collections_trend",
  "top_customers",
  "pending_approvals",
  "cash_flow",
  "attention_items",
  "recent_activity",
  "reconciliation_exceptions",
  "compliance_items",
];

function summary(overrides: Record<string, unknown> = {}): DashboardSummary {
  const metrics: Record<string, unknown> = Object.fromEntries(
    METRIC_KEYS.map((k) => [k, off()]),
  );
  Object.assign(metrics, overrides);
  return {
    as_of_date: "2026-12-05",
    period: { from_date: "2026-12-01", to_date: "2026-12-05" },
    meta: {
      company_id: "1",
      currency: "INR",
      timezone: "Asia/Kolkata",
      from_date: "2026-12-01",
      to_date: "2026-12-05",
      as_of_date: "2026-12-05",
      financial_year_id: "7",
      financial_year: {
        id: "7",
        name: "FY 2026-27",
        start_date: "2026-04-01",
        end_date: "2027-03-31",
      },
      generated_at: "2026-12-05T08:00:00Z",
    },
    metrics,
  } as unknown as DashboardSummary;
}

const cmp = (previous: string, change: string) => ({
  available: true,
  value: { previous_amount: previous, absolute_change: change },
});

const amount = (value: string, comparison?: unknown) =>
  on({ amount: value, comparison });

/* ---- comparison ---------------------------------------------------- */

describe("buildDelta", () => {
  it("keeps the API's unavailable reason instead of inventing a number", () => {
    const result = buildDelta(
      100,
      readComparison({
        available: false,
        value: null,
        reason: "no_data_in_period",
      }),
    );
    expect(result).toMatchObject({
      status: "unavailable",
      reason: "no_data_in_period",
    });
  });

  it("reports no comparison when the metric carries none", () => {
    expect(buildDelta(100, readComparison(undefined))).toMatchObject({
      status: "unavailable",
    });
  });

  it("derives a percentage from a positive previous value", () => {
    const result = buildDelta(80, readComparison(cmp("100", "-20")));
    expect(result.status === "ok" && result.delta.pct).toBeCloseTo(-20);
    expect(result.status === "ok" && result.delta.direction).toBe("down");
  });

  it("derives the previous value when only the change is returned", () => {
    const result = buildDelta(
      150,
      readComparison({ available: true, value: { absolute_change: "50" } }),
    );
    expect(result.status === "ok" && result.delta.previous).toBe(100);
  });

  it("never emits a percentage for a zero baseline", () => {
    const result = buildDelta(50, readComparison(cmp("0", "50")));
    expect(result.status === "ok" && result.delta.pct).toBeUndefined();
    expect(result.status === "ok" && result.delta.pctNote).toMatch(/zero/i);
  });

  it("never emits a percentage for a negative baseline", () => {
    const result = buildDelta(50, readComparison(cmp("-10", "60")));
    expect(result.status === "ok" && result.delta.pct).toBeUndefined();
    expect(result.status === "ok" && result.delta.pctNote).toMatch(/negative/i);
  });

  it("respects a percentage reason supplied by the API", () => {
    const comparison = readComparison({
      available: true,
      value: {
        previous_amount: "100",
        absolute_change: "10",
        percentage_change: { available: false, reason: "zero_baseline" },
      },
    });
    const result = buildDelta(110, comparison);
    expect(result.status === "ok" && result.delta.pct).toBeUndefined();
  });

  it("treats a tiny change as flat", () => {
    const result = buildDelta(100, readComparison(cmp("100", "0")));
    expect(result.status === "ok" && result.delta.direction).toBe("flat");
  });

  it("says unreadable rather than guessing when no fields are recognised", () => {
    expect(
      buildDelta(
        100,
        readComparison({ available: true, value: { something_else: 1 } }),
      ),
    ).toEqual({ status: "unreadable" });
  });
});

/* ---- aging / customers -------------------------------------------- */

describe("buildAging", () => {
  it("computes shares, past-due and 90+ share", () => {
    const view = buildAging([
      { bucket: "current", amount: "600.00", invoice_count: 3 },
      { bucket: "1_30", amount: "200.00", invoice_count: 2 },
      { bucket: "over_90", amount: "200.00", invoice_count: 1 },
    ]);
    expect(view.total).toBe(1000);
    expect(view.pastDue).toBe(400);
    expect(view.pastDueShare).toBeCloseTo(0.4);
    expect(view.over90Share).toBeCloseTo(0.2);
    expect(view.buckets).toHaveLength(5);
  });

  it("gives undefined shares for an empty ledger instead of NaN", () => {
    const view = buildAging([]);
    expect(view.pastDueShare).toBeUndefined();
    expect(view.buckets.every((b) => b.share === undefined)).toBe(true);
  });
});

describe("buildCustomers", () => {
  const rows = [
    { party_id: "a", name: "A", outstanding_amount: "300.00" },
    { party_id: "b", name: "B", outstanding_amount: "500.00" },
  ];

  it("measures shares against total receivables and sorts by amount", () => {
    const view = buildCustomers(rows, 2000);
    expect(view.rows[0].name).toBe("B");
    expect(view.rows[0].share).toBeCloseTo(0.25);
    expect(view.topShare).toBeCloseTo(0.4);
    expect(view.remainder).toBe(1200);
  });

  it("makes no concentration claim without a denominator", () => {
    const view = buildCustomers(rows, undefined);
    expect(view.topShare).toBeUndefined();
    expect(view.rows[0].share).toBeUndefined();
  });
});

/* ---- filters ------------------------------------------------------- */

const anchor = (asOf: string): FilterAnchor => ({
  asOf,
  fyId: "7",
  fyStart: "2026-04-01",
  fyEnd: "2027-03-31",
  fyName: "FY 2026-27",
});
const blank = { from: "", to: "" };

describe("buildFilters", () => {
  it.each([
    ["2026-12-05", "2026-10-01"],
    ["2026-04-20", "2026-04-01"],
    ["2027-02-10", "2027-01-01"],
    ["2026-08-31", "2026-07-01"],
  ])("quarter for %s starts %s", (asOf, from) => {
    expect(buildFilters("quarter", anchor(asOf), blank).from_date).toBe(from);
  });

  it("starts the month on day one", () => {
    expect(buildFilters("month", anchor("2026-12-05"), blank).from_date).toBe(
      "2026-12-01",
    );
  });

  it("passes the financial year id for the FY preset", () => {
    expect(
      buildFilters("financial-year", anchor("2026-12-05"), blank),
    ).toMatchObject({
      financial_year_id: "7",
      from_date: "2026-04-01",
      to_date: "2026-12-05",
    });
  });

  it("allows custom ranges to cross years and never sends a year id with the flag", () => {
    const filters = buildFilters("custom", anchor("2026-12-05"), {
      from: "2026-01-01",
      to: "2026-11-30",
    });
    expect(filters.include_all_financial_years).toBe(true);
    expect(filters.financial_year_id).toBeUndefined();
    expect(filters.as_of_date).toBe("2026-11-30");
  });
});

describe("validateCustomRange", () => {
  it("rejects missing, reversed and future ranges", () => {
    expect(validateCustomRange({ from: "", to: "" })).toBeDefined();
    expect(
      validateCustomRange({ from: "2026-02-01", to: "2026-01-01" }),
    ).toBeDefined();
    expect(
      validateCustomRange(
        { from: "2026-01-01", to: "2026-12-31" },
        "2026-12-05",
      ),
    ).toBeDefined();
    expect(
      validateCustomRange(
        { from: "2026-01-01", to: "2026-12-05" },
        "2026-12-05",
      ),
    ).toBeUndefined();
  });
});

/* ---- readout and rules -------------------------------------------- */

describe("buildReadout", () => {
  it("is insufficient when nothing is available, and says why", () => {
    const readout = buildReadout(buildInsightsModel(summary()));
    expect(readout.mode).toBe("insufficient");
    expect(readout.notes.length).toBeGreaterThan(0);
  });

  it("falls back to a snapshot when there is no comparison", () => {
    const readout = buildReadout(
      buildInsightsModel(summary({ billed_sales: amount("100000.00") })),
    );
    expect(readout.mode).toBe("snapshot");
    expect(readout.headline).toMatch(/billed/i);
  });

  it("builds a comparative headline from measured change only", () => {
    const readout = buildReadout(
      buildInsightsModel(
        summary({ billed_sales: amount("80000.00", cmp("100000", "-20000")) }),
      ),
    );
    expect(readout.mode).toBe("comparative");
    expect(readout.headline).toContain("fell 20.0%");
    expect(readout.headline).not.toMatch(/because/i);
  });
});

describe("evaluateInsights", () => {
  it("flags a large fall in billed sales as high severity", () => {
    const { insights } = evaluateInsights(
      buildInsightsModel(
        summary({ billed_sales: amount("70000.00", cmp("100000", "-30000")) }),
      ),
    );
    expect(insights.find((i) => i.id === "billed-sales-drop")?.severity).toBe(
      "high",
    );
  });

  it("skips, rather than guesses, when data is unavailable", () => {
    const { insights, skipped } = evaluateInsights(
      buildInsightsModel(summary()),
    );
    expect(insights).toHaveLength(0);
    expect(skipped.map((s) => s.id)).toContain("billed-sales-drop");
  });

  it("flags a high overdue share with an as-of window in the evidence", () => {
    const { insights } = evaluateInsights(
      buildInsightsModel(
        summary({
          receivables: on({ amount: "1000.00", invoice_count: 4 }),
          overdue_receivables: on({ amount: "400.00", invoice_count: 2 }),
        }),
      ),
    );
    const finding = insights.find((i) => i.id === "overdue-share");
    expect(finding?.evidence).toContain("2026-12-05");
  });

  it("reports missing due dates as data quality, not delinquency", () => {
    const { insights } = evaluateInsights(
      buildInsightsModel(
        summary({
          receivables_no_due_date: on({ amount: "5000.00", invoice_count: 2 }),
        }),
      ),
    );
    const finding = insights.find((i) => i.id === "no-due-date");
    expect(finding?.severity).toBe("info");
    expect(finding?.why).toMatch(/data-quality/i);
  });
});
