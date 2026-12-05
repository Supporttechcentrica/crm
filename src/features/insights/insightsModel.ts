/**
 * Insights view-model.
 *
 * Pure functions only: they turn the company-scoped dashboard summary into the
 * shapes the Insights UI renders. Nothing here fetches, formats JSX, or guesses.
 * Three rules are enforced everywhere:
 *   1. Unavailable / unauthorised / unsupported is never converted to zero.
 *   2. Percentages are only derived from a trustworthy previous-period value.
 *   3. Derived measures are named as derived and carry their own definition.
 */
import type {
  DashboardSummary,
  DashboardSummaryFilters,
} from "../shell/dashboardSummaryDataSource";

/* ------------------------------------------------------------------ */
/* Readings                                                            */
/* ------------------------------------------------------------------ */

export type Reading<T> =
  { ok: true; value: T } | { ok: false; reason?: string };

type MetricLike<T> =
  | { available: true; value: T }
  | { available: false; value: null; reason?: string };

export function read<T>(metric: MetricLike<T>): Reading<T> {
  return metric.available
    ? { ok: true, value: metric.value }
    : { ok: false, reason: metric.reason };
}

export function unavailableReason(reason?: string): string {
  switch (reason) {
    case "permission_required":
      return "You do not have permission to view this metric.";
    case "not_supported":
      return "This data is not available from the backend yet.";
    case "no_data_in_period":
      return "No posted data is available for this period.";
    case "currency_mixed":
      return "This metric contains unsupported mixed-currency data.";
    case "forbidden_scope":
      return "This metric is unavailable for the selected scope.";
    case "zero_baseline":
      return "A percentage change is unavailable because the prior value is zero.";
    case "negative_baseline":
      return "A percentage change is unavailable because the prior value is negative.";
    default:
      return "This metric is currently unavailable.";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, depth = 0): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()))
    return Number(value);
  if (isRecord(value) && depth < 2) {
    for (const key of ["amount", "value", "count"]) {
      if (key in value) {
        const parsed = num(value[key], depth + 1);
        if (parsed !== undefined) return parsed;
      }
    }
  }
  return undefined;
}

function pick(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function formatDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function formatRange(from?: string | null, to?: string | null): string {
  if (!from || !to) return "—";
  return from === to
    ? formatDate(from)
    : `${formatDate(from)} to ${formatDate(to)}`;
}

export function formatPercent(value: number, digits = 1): string {
  return `${Math.abs(value).toFixed(digits)}%`;
}

/* ------------------------------------------------------------------ */
/* Comparison                                                          */
/* ------------------------------------------------------------------ */

export type Polarity = "higher-better" | "lower-better" | "neutral";
export type Direction = "up" | "down" | "flat";

export type Comparison =
  | { status: "none" }
  | { status: "unavailable"; reason?: string }
  | {
      status: "available";
      previous?: number;
      change?: number;
      pctReason?: string;
      direction?: Direction;
      from?: string;
      to?: string;
    };

export type Delta = {
  current: number;
  previous: number;
  change: number;
  /** Percentage change. Undefined when the baseline makes it undefined. */
  pct?: number;
  pctNote?: string;
  direction: Direction;
  from?: string;
  to?: string;
};

export type DeltaResult =
  | { status: "ok"; delta: Delta }
  | { status: "unavailable"; reason?: string; note: string }
  | { status: "unreadable" };

/*
 * ASSUMPTION — single place to adjust.
 * The API guide describes an available comparison only in prose: its `value`
 * holds previous-period dates, previous amount/count, absolute change, a
 * percentage-change wrapper and a direction. Exact field names are not
 * documented, so the aliases below are tried in order. If the real payload
 * uses other names, add them here; nothing else in the UI needs to change.
 * If nothing is recognised the UI says "comparison not readable" rather than
 * showing a wrong number.
 */
const PREVIOUS_KEYS = [
  "previous_amount",
  "previous_count",
  "previous_value",
  "previous",
  "prior_amount",
  "prior",
];
const CHANGE_KEYS = [
  "absolute_change",
  "change_amount",
  "change",
  "delta",
  "difference",
];
const PERCENT_KEYS = [
  "percentage_change",
  "percent_change",
  "pct_change",
  "change_percent",
];
const DIRECTION_KEYS = ["direction", "trend"];
const PERIOD_KEYS = ["previous_period", "comparison_period", "period"];

function toDirection(value: unknown): Direction | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.toLowerCase();
  if (text.includes("up") || text.includes("increase")) return "up";
  if (text.includes("down") || text.includes("decrease")) return "down";
  if (["flat", "none", "unchanged", "same"].some((k) => text.includes(k)))
    return "flat";
  return undefined;
}

export function readComparison(raw: unknown): Comparison {
  if (!isRecord(raw) || typeof raw.available !== "boolean")
    return { status: "none" };
  if (!raw.available) {
    return {
      status: "unavailable",
      reason: typeof raw.reason === "string" ? raw.reason : undefined,
    };
  }
  const details = isRecord(raw.value) ? raw.value : {};
  const percentRaw = pick(details, PERCENT_KEYS);
  const period = pick(details, PERIOD_KEYS);
  const periodRecord = isRecord(period) ? period : undefined;
  return {
    status: "available",
    previous: num(pick(details, PREVIOUS_KEYS)),
    change: num(pick(details, CHANGE_KEYS)),
    pctReason:
      isRecord(percentRaw) &&
      percentRaw.available === false &&
      typeof percentRaw.reason === "string"
        ? percentRaw.reason
        : undefined,
    direction: toDirection(pick(details, DIRECTION_KEYS)),
    from:
      typeof periodRecord?.from_date === "string"
        ? periodRecord.from_date
        : typeof details.previous_from_date === "string"
          ? details.previous_from_date
          : undefined,
    to:
      typeof periodRecord?.to_date === "string"
        ? periodRecord.to_date
        : typeof details.previous_to_date === "string"
          ? details.previous_to_date
          : undefined,
  };
}

export function buildDelta(
  current: number,
  comparison: Comparison,
): DeltaResult {
  if (comparison.status === "none") {
    return {
      status: "unavailable",
      note: "No comparison was returned for this metric.",
    };
  }
  if (comparison.status === "unavailable") {
    return {
      status: "unavailable",
      reason: comparison.reason,
      note: unavailableReason(comparison.reason),
    };
  }
  let { previous, change } = comparison;
  if (previous === undefined && change !== undefined)
    previous = current - change;
  if (change === undefined && previous !== undefined)
    change = current - previous;
  if (previous === undefined || change === undefined)
    return { status: "unreadable" };

  let pct: number | undefined;
  let pctNote: string | undefined;
  if (comparison.pctReason) {
    pctNote = unavailableReason(comparison.pctReason);
  } else if (previous > 0) {
    pct = (change / previous) * 100;
  } else {
    pctNote = unavailableReason(
      previous === 0 ? "zero_baseline" : "negative_baseline",
    );
  }
  const direction: Direction =
    Math.abs(change) < 0.005 ? "flat" : change > 0 ? "up" : "down";
  return {
    status: "ok",
    delta: {
      current,
      previous,
      change,
      pct,
      pctNote,
      direction,
      from: comparison.from,
      to: comparison.to,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Movements (one metric + its comparison)                             */
/* ------------------------------------------------------------------ */

export type Movement =
  | {
      state: "ok";
      value: number;
      /** Exact decimal string for money, undefined for counts. */
      exact?: string;
      invoiceCount?: number;
      delta: DeltaResult;
    }
  | { state: "unavailable"; reason?: string };

function movementOf(
  metric: MetricLike<Record<string, unknown>>,
  field: "amount" | "count" | "invoice_count",
): Movement {
  if (!metric.available) return { state: "unavailable", reason: metric.reason };
  const value = metric.value;
  const parsed = num(value[field]);
  if (parsed === undefined) return { state: "unavailable" };
  return {
    state: "ok",
    value: parsed,
    exact:
      field === "amount" && typeof value[field] === "string"
        ? (value[field] as string)
        : undefined,
    invoiceCount: num(value.invoice_count),
    delta: buildDelta(parsed, readComparison(value.comparison)),
  };
}

/* ------------------------------------------------------------------ */
/* Aging                                                               */
/* ------------------------------------------------------------------ */

export const AGING_ORDER = [
  "current",
  "1_30",
  "31_60",
  "61_90",
  "over_90",
] as const;
export type AgingKey = (typeof AGING_ORDER)[number];

const AGING_LABELS: Record<AgingKey, string> = {
  current: "Current",
  "1_30": "1–30 days",
  "31_60": "31–60 days",
  "61_90": "61–90 days",
  over_90: "Over 90 days",
};

export type AgingBucketView = {
  key: AgingKey;
  label: string;
  amount: number;
  exact: string;
  count: number;
  share?: number;
};

export type AgingView = {
  buckets: AgingBucketView[];
  total: number;
  totalCount: number;
  pastDue: number;
  pastDueShare?: number;
  over90Share?: number;
};

export function buildAging(
  rows: Array<{ bucket: string; amount: string; invoice_count: number }>,
): AgingView {
  const byKey = new Map(rows.map((row) => [row.bucket, row]));
  const base = AGING_ORDER.map((key) => {
    const row = byKey.get(key);
    return {
      key,
      label: AGING_LABELS[key],
      amount: row ? Number(row.amount) : 0,
      exact: row?.amount ?? "0.00",
      count: row?.invoice_count ?? 0,
    };
  });
  const total = base.reduce((sum, bucket) => sum + bucket.amount, 0);
  const totalCount = base.reduce((sum, bucket) => sum + bucket.count, 0);
  const pastDue = base
    .filter((bucket) => bucket.key !== "current")
    .reduce((sum, bucket) => sum + bucket.amount, 0);
  const over90 = base.find((bucket) => bucket.key === "over_90")?.amount ?? 0;
  return {
    buckets: base.map((bucket) => ({
      ...bucket,
      share: total > 0 ? bucket.amount / total : undefined,
    })),
    total,
    totalCount,
    pastDue,
    pastDueShare: total > 0 ? pastDue / total : undefined,
    over90Share: total > 0 ? over90 / total : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Trend                                                               */
/* ------------------------------------------------------------------ */

export type TrendRow = {
  start: string;
  end: string;
  label: string;
  sales: number;
  collections?: number;
};

export type TrendView = {
  rows: TrendRow[];
  granularity: "day" | "week" | "month";
  totalSales: number;
  totalCollections?: number;
  collectionsReason?: string;
};

function trendLabel(start: string, end: string): string {
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const month = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    timeZone: "UTC",
  });
  if (start === end)
    return `${startDate.getUTCDate()} ${month.format(startDate)}`;
  if (start.slice(0, 7) === end.slice(0, 7) && start.slice(8) === "01")
    return `${month.format(startDate)} ${start.slice(2, 4)}`;
  return `${startDate.getUTCDate()} ${month.format(startDate)} – ${endDate.getUTCDate()} ${month.format(endDate)}`;
}

function granularityOf(
  rows: Array<{ start: string; end: string }>,
): TrendView["granularity"] {
  const first = rows[0];
  if (!first) return "month";
  const days =
    (Date.parse(`${first.end}T00:00:00Z`) -
      Date.parse(`${first.start}T00:00:00Z`)) /
      86_400_000 +
    1;
  return days <= 1 ? "day" : days <= 7 ? "week" : "month";
}

/* ------------------------------------------------------------------ */
/* Tax, customers                                                      */
/* ------------------------------------------------------------------ */

export type TaxPartKey = "cgst" | "sgst" | "igst" | "cess";
export type TaxView = {
  total: number;
  parts: Array<{
    key: TaxPartKey;
    label: string;
    amount: number;
    exact: string;
    share?: number;
  }>;
};

export function buildTax(value: Record<TaxPartKey, string>): TaxView {
  const labels: Record<TaxPartKey, string> = {
    cgst: "CGST",
    sgst: "SGST",
    igst: "IGST",
    cess: "Cess",
  };
  const keys: TaxPartKey[] = ["cgst", "sgst", "igst", "cess"];
  const total = keys.reduce((sum, key) => sum + Number(value[key]), 0);
  return {
    total,
    parts: keys.map((key) => ({
      key,
      label: labels[key],
      amount: Number(value[key]),
      exact: value[key],
      share: total > 0 ? Number(value[key]) / total : undefined,
    })),
  };
}

export type CustomerRow = {
  id: string;
  name: string;
  amount: number;
  exact: string;
  /** Share of TOTAL receivables, not of the listed customers. */
  share?: number;
  invoices?: number;
};

export type CustomersView = {
  rows: CustomerRow[];
  topSum: number;
  topShare?: number;
  receivablesTotal?: number;
  /** Receivables not itemised by the (possibly truncated) feed. */
  remainder?: number;
};

export function buildCustomers(
  customers: Array<{
    party_id: string;
    name: string;
    outstanding_amount: string;
    invoice_count?: number;
  }>,
  receivablesTotal?: number,
): CustomersView {
  const rows = [...customers]
    .sort((a, b) => Number(b.outstanding_amount) - Number(a.outstanding_amount))
    .map((customer) => ({
      id: customer.party_id,
      name: customer.name,
      amount: Number(customer.outstanding_amount),
      exact: customer.outstanding_amount,
      invoices: customer.invoice_count,
      share:
        receivablesTotal && receivablesTotal > 0
          ? Number(customer.outstanding_amount) / receivablesTotal
          : undefined,
    }));
  const topSum = rows.reduce((sum, row) => sum + row.amount, 0);
  const hasDenominator = receivablesTotal !== undefined && receivablesTotal > 0;
  return {
    rows,
    topSum,
    topShare: hasDenominator ? topSum / receivablesTotal : undefined,
    receivablesTotal,
    remainder:
      hasDenominator && receivablesTotal >= topSum
        ? receivablesTotal - topSum
        : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

export type PeriodPreset = "month" | "quarter" | "financial-year" | "custom";
export type CustomRange = { from: string; to: string };

/** Stable reference captured from the first successful load ("today" for the company). */
export type FilterAnchor = {
  asOf: string;
  fyId?: string;
  fyStart?: string;
  fyEnd?: string;
  fyName?: string;
};

export function anchorFrom(data: DashboardSummary): FilterAnchor {
  const fy = data.meta.financial_year;
  return {
    asOf: data.meta.as_of_date,
    fyId: fy?.id ?? data.meta.financial_year_id ?? undefined,
    fyStart: fy?.start_date,
    fyEnd: fy?.end_date,
    fyName: fy?.name,
  };
}

export function validateCustomRange(
  range: CustomRange,
  today?: string,
): string | undefined {
  const valid = /^\d{4}-\d{2}-\d{2}$/;
  if (!valid.test(range.from) || !valid.test(range.to))
    return "Choose both a start and an end date.";
  if (range.from > range.to)
    return "The start date must be on or before the end date.";
  if (today && range.to > today) return "The end date cannot be in the future.";
  return undefined;
}

export function buildFilters(
  preset: PeriodPreset,
  anchor: FilterAnchor,
  custom: CustomRange,
): DashboardSummaryFilters {
  const [year, month] = anchor.asOf.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const base = { to_date: anchor.asOf, as_of_date: anchor.asOf };

  if (preset === "month") {
    return { ...base, from_date: `${year}-${pad(month)}-01` };
  }
  if (preset === "quarter") {
    // Indian financial-year quarters: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar.
    const startMonth = month >= 4 ? 4 + Math.floor((month - 4) / 3) * 3 : 1;
    return { ...base, from_date: `${year}-${pad(startMonth)}-01` };
  }
  if (preset === "financial-year") {
    const from =
      anchor.fyStart ?? (month >= 4 ? `${year}-04-01` : `${year - 1}-04-01`);
    const to =
      anchor.fyEnd && anchor.fyEnd < anchor.asOf ? anchor.fyEnd : anchor.asOf;
    return {
      from_date: from,
      to_date: to,
      as_of_date: anchor.asOf,
      ...(anchor.fyId ? { financial_year_id: anchor.fyId } : {}),
    };
  }
  // Custom: balances are read at the end of the chosen range, and the range
  // may cross financial years, so the all-years flag is always sent.
  return {
    from_date: custom.from,
    to_date: custom.to,
    as_of_date: custom.to,
    include_all_financial_years: true,
  };
}

/* ------------------------------------------------------------------ */
/* Full model                                                          */
/* ------------------------------------------------------------------ */

export type FeedState = {
  key: string;
  label: string;
  description: string;
  ok: boolean;
  reason?: string;
  count?: number;
};

export type InsightsModel = {
  context: {
    currency: string;
    timezone: string | null;
    from: string;
    to: string;
    asOf: string;
    generatedAt: string;
    comparisonFrom?: string;
    comparisonTo?: string;
    financialYear?: string;
  };
  billedSales: Movement;
  totalInvoiced: Movement;
  collections: Movement;
  receivables: Movement;
  payables: Movement;
  overdue: Movement;
  pendingApprovals: Movement;
  draftInvoices: Reading<{ count: number; amount: string }>;
  noDueDate: Reading<{ count: number; amount: number; exact: string }>;
  tax: Reading<TaxView>;
  trend: Reading<TrendView>;
  receivablesAging: Reading<AgingView>;
  payablesAging: Reading<AgingView>;
  /** Derived: overdue receivables ÷ receivables, same as-of date. */
  overdueShare?: { share: number; overdue: number; receivables: number };
  /** Derived: collections ÷ total invoiced (both incl. tax), unmatched flows. */
  collectedVsInvoiced?: number;
  customers: Reading<CustomersView>;
  cash: Reading<{ exact: string }>;
  gst: Reading<{ exact: string; basis: string; asOf: string }>;
  feeds: FeedState[];
};

export function buildInsightsModel(data: DashboardSummary): InsightsModel {
  const m = data.metrics;
  const meta = data.meta as Record<string, unknown>;
  const comparisonPeriod = isRecord(meta.comparison_period)
    ? meta.comparison_period
    : undefined;

  const billedSales = movementOf(m.billed_sales, "amount");
  const totalInvoiced = movementOf(m.total_invoiced, "amount");
  const collections = movementOf(m.collections, "amount");
  const receivables = movementOf(m.receivables, "amount");
  const payables = movementOf(m.payables, "amount");
  const overdue = movementOf(m.overdue_receivables, "amount");
  const pendingApprovals = movementOf(m.pending_approvals, "count");

  const receivablesReading = read(m.receivables);
  const overdueReading = read(m.overdue_receivables);
  const overdueShare =
    receivablesReading.ok &&
    overdueReading.ok &&
    Number(receivablesReading.value.amount) > 0
      ? {
          share:
            Number(overdueReading.value.amount) /
            Number(receivablesReading.value.amount),
          overdue: Number(overdueReading.value.amount),
          receivables: Number(receivablesReading.value.amount),
        }
      : undefined;

  // Trend: sales is required; collections degrades gracefully.
  const revenueTrend = read(m.revenue_trend);
  const collectionsTrend = read(m.collections_trend);
  let trend: Reading<TrendView>;
  if (!revenueTrend.ok) {
    trend = { ok: false, reason: revenueTrend.reason };
  } else {
    const byPeriod = collectionsTrend.ok
      ? new Map(
          collectionsTrend.value.map((row) => [
            `${row.period_start}|${row.period_end}`,
            Number(row.collections.amount),
          ]),
        )
      : undefined;
    const rows: TrendRow[] = revenueTrend.value.map((row) => ({
      start: row.period_start,
      end: row.period_end,
      label: trendLabel(row.period_start, row.period_end),
      sales: Number(row.billed_sales.amount),
      collections: byPeriod?.get(`${row.period_start}|${row.period_end}`),
    }));
    trend = {
      ok: true,
      value: {
        rows,
        granularity: granularityOf(
          rows.map((r) => ({ start: r.start, end: r.end })),
        ),
        totalSales: rows.reduce((sum, row) => sum + row.sales, 0),
        totalCollections: byPeriod
          ? rows.reduce((sum, row) => sum + (row.collections ?? 0), 0)
          : undefined,
        collectionsReason: collectionsTrend.ok
          ? undefined
          : collectionsTrend.reason,
      },
    };
  }

  const taxReading = read(m.tax_collected);
  const agingR = read(m.receivables_aging);
  const agingP = read(m.payables_aging);
  const customersReading = read(m.top_customers);
  const noDue = read(m.receivables_no_due_date);
  const drafts = read(m.draft_invoices);
  const cash = read(m.cash_position);
  const gst = read(m.estimated_gst_liability);

  const feedOf = (
    key: string,
    label: string,
    description: string,
    metric:
      | { available: true; value: unknown }
      | { available: false; value: null; reason?: string },
  ): FeedState =>
    metric.available
      ? {
          key,
          label,
          description,
          ok: true,
          count: Array.isArray(metric.value) ? metric.value.length : undefined,
        }
      : { key, label, description, ok: false, reason: metric.reason };

  return {
    context: {
      currency: data.meta.currency,
      timezone: data.meta.timezone,
      from: data.period.from_date,
      to: data.period.to_date,
      asOf: data.meta.as_of_date,
      generatedAt: data.meta.generated_at,
      comparisonFrom:
        typeof comparisonPeriod?.from_date === "string"
          ? comparisonPeriod.from_date
          : undefined,
      comparisonTo:
        typeof comparisonPeriod?.to_date === "string"
          ? comparisonPeriod.to_date
          : undefined,
      financialYear: data.meta.financial_year?.name,
    },
    billedSales,
    totalInvoiced,
    collections,
    receivables: { ...receivables },
    payables,
    overdue,
    pendingApprovals,
    draftInvoices: drafts.ok
      ? {
          ok: true,
          value: {
            count: drafts.value.invoice_count,
            amount: drafts.value.amount,
          },
        }
      : drafts,
    noDueDate: noDue.ok
      ? {
          ok: true,
          value: {
            count: noDue.value.invoice_count,
            amount: Number(noDue.value.amount),
            exact: noDue.value.amount,
          },
        }
      : noDue,
    tax: taxReading.ok
      ? { ok: true, value: buildTax(taxReading.value) }
      : taxReading,
    trend,
    receivablesAging: agingR.ok
      ? { ok: true, value: buildAging(agingR.value) }
      : agingR,
    payablesAging: agingP.ok
      ? { ok: true, value: buildAging(agingP.value) }
      : agingP,
    overdueShare,
    collectedVsInvoiced:
      collections.state === "ok" &&
      totalInvoiced.state === "ok" &&
      totalInvoiced.value > 0
        ? collections.value / totalInvoiced.value
        : undefined,
    customers: customersReading.ok
      ? {
          ok: true,
          value: buildCustomers(
            customersReading.value,
            receivablesReading.ok
              ? Number(receivablesReading.value.amount)
              : undefined,
          ),
        }
      : customersReading,
    cash: cash.ok ? { ok: true, value: { exact: cash.value.amount } } : cash,
    gst: gst.ok
      ? {
          ok: true,
          value: {
            exact: gst.value.amount,
            basis: gst.value.basis,
            asOf: gst.value.as_of_date,
          },
        }
      : gst,
    feeds: [
      feedOf(
        "compliance",
        "Compliance obligations",
        "Due dates, owners and filing status.",
        m.compliance_items,
      ),
      feedOf(
        "reconciliation",
        "Reconciliation exceptions",
        "Unmatched bank-statement items.",
        m.reconciliation_exceptions,
      ),
      feedOf(
        "cash-flow",
        "Cash flow",
        "External inflows and outflows.",
        m.cash_flow,
      ),
      feedOf(
        "attention",
        "Attention items",
        "Backend-ranked items needing action.",
        m.attention_items,
      ),
    ],
  };
}
