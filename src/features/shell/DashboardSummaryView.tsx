import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import {
  addMoney,
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import type {
  DashboardCashFlowBucket,
  DashboardRecentActivityEvent,
  DashboardSummary,
  DashboardSummaryFilters,
  DashboardSummaryMetrics,
} from "./dashboardSummaryDataSource";
import { useDashboardSummary } from "./useDashboardSummary";
import { getPaymentDataSource } from "../payments/paymentDataSource";
import "../prototypes/executive.css";
import "./dashboard.css";

type Props = {
  companyId: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
  view: "dashboard" | "executive";
  userName?: string;
  companyName?: string;
};

type MetricState = {
  available: boolean;
  value: unknown;
  reason?: string;
};

type ComparisonState = {
  available: boolean;
  reason?: string;
};

type AgingRow = {
  bucket: string;
  invoice_count: number;
  amount: string;
};

type TrendRow = {
  period_start: string;
  period_end: string;
  billed_sales: string;
  collections?: string;
};

type ExecutivePeriod = "month" | "quarter" | "financial-year";
type FinancialFlowPeriod = "5D" | "1M" | "3M" | "1Y" | "FY";

const financialFlowPeriods: FinancialFlowPeriod[] = [
  "5D",
  "1M",
  "3M",
  "1Y",
  "FY",
];

const agingBuckets = [
  { key: "current", label: "Current" },
  { key: "1_30", label: "1–30 days" },
  { key: "31_60", label: "31–60 days" },
  { key: "61_90", label: "61–90 days" },
  { key: "over_90", label: "90+ days" },
] as const;

const executivePeriods: Array<{ value: ExecutivePeriod; label: string }> = [
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "financial-year", label: "Financial year" },
];

function unavailableReason(reason?: string): string {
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

function metricAmount(
  metric: MetricState,
  field = "amount",
): string | undefined {
  if (!metric.available || typeof metric.value !== "object" || !metric.value)
    return undefined;
  const value = metric.value as Record<string, unknown>;
  return typeof value[field] === "string" ? value[field] : undefined;
}

function metricCount(metric: MetricState, field = "count"): number | undefined {
  if (!metric.available || typeof metric.value !== "object" || !metric.value)
    return undefined;
  const value = metric.value as Record<string, unknown>;
  return typeof value[field] === "number" ? value[field] : undefined;
}

function metricComparison(metric: MetricState): ComparisonState | undefined {
  if (!metric.available || typeof metric.value !== "object" || !metric.value)
    return undefined;
  const value = metric.value as Record<string, unknown>;
  if (typeof value.comparison !== "object" || !value.comparison)
    return undefined;
  const comparison = value.comparison as Record<string, unknown>;
  if (typeof comparison.available !== "boolean") return undefined;
  return {
    available: comparison.available,
    reason:
      typeof comparison.reason === "string" ? comparison.reason : undefined,
  };
}

function comparisonLabel(metric: MetricState): string {
  const comparison = metricComparison(metric);
  if (!comparison) return "";
  return comparison.available
    ? "Previous-period comparison available"
    : "Previous-period comparison unavailable";
}

function getAgingRows(metric: MetricState): AgingRow[] | undefined {
  if (!metric.available || !Array.isArray(metric.value)) return undefined;
  return metric.value as AgingRow[];
}

function getTrendRows(
  metrics: DashboardSummaryMetrics,
): TrendRow[] | undefined {
  const revenue = metrics.revenue_trend;
  const collections = metrics.collections_trend;
  if (!revenue.available || !collections.available) return undefined;

  const collectionsByPeriod = new Map(
    collections.value.map((row) => [
      `${row.period_start}-${row.period_end}`,
      row.collections.amount,
    ]),
  );
  return revenue.value.map((row) => ({
    period_start: row.period_start,
    period_end: row.period_end,
    billed_sales: row.billed_sales.amount,
    collections: collectionsByPeriod.get(
      `${row.period_start}-${row.period_end}`,
    ),
  }));
}

function getPeriodFilters(
  period: ExecutivePeriod,
  data: DashboardSummary,
): DashboardSummaryFilters {
  const asOfDate = data.meta.as_of_date;
  const [year, month] = asOfDate.split("-").map(Number);
  let fromDate: string;
  const filters: DashboardSummaryFilters = {
    to_date: asOfDate,
    as_of_date: asOfDate,
  };

  if (period === "month") {
    fromDate = `${year}-${String(month).padStart(2, "0")}-01`;
  } else if (period === "quarter") {
    const fiscalMonth = month >= 4 ? month - 4 : month + 8;
    const firstQuarterMonth = 4 + Math.floor(fiscalMonth / 3) * 3;
    const quarterMonth = ((firstQuarterMonth - 1) % 12) + 1;
    fromDate = `${year}-${String(quarterMonth).padStart(2, "0")}-01`;
  } else {
    const financialYear = data.meta.financial_year;
    fromDate =
      financialYear?.start_date ??
      (month >= 4 ? `${year}-04-01` : `${year - 1}-04-01`);
    const financialYearId = financialYear?.id ?? data.meta.financial_year_id;
    if (financialYearId) {
      filters.financial_year_id = financialYearId;
    }
  }

  return { ...filters, from_date: fromDate };
}

function dateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getFinancialFlowFilters(
  period: FinancialFlowPeriod,
  data: DashboardSummary,
): DashboardSummaryFilters {
  const asOfDate = data.meta.as_of_date;
  const [year, month, day] = asOfDate.split("-").map(Number);
  const asOf = new Date(Date.UTC(year, month - 1, day));
  const financialYear = data.meta.financial_year;
  const financialYearStart =
    financialYear?.start_date ??
    (month >= 4 ? `${year}-04-01` : `${year - 1}-04-01`);
  const from = new Date(asOf);
  const filters: DashboardSummaryFilters = {
    to_date: asOfDate,
    as_of_date: asOfDate,
  };

  if (period === "5D") {
    from.setUTCDate(from.getUTCDate() - 4);
  } else if (period === "1M") {
    from.setUTCDate(1);
  } else if (period === "3M") {
    from.setUTCDate(1);
    from.setUTCMonth(from.getUTCMonth() - 2);
  } else if (period === "1Y") {
    from.setUTCDate(1);
    from.setUTCMonth(from.getUTCMonth() - 11);
  } else {
    const financialYearId = financialYear?.id ?? data.meta.financial_year_id;
    if (financialYearId) filters.financial_year_id = financialYearId;
    return { ...filters, from_date: financialYearStart };
  }

  const fromDate = dateString(from);
  if (fromDate < financialYearStart) {
    filters.include_all_financial_years = true;
  }
  return { ...filters, from_date: fromDate };
}

function DashboardState({
  view,
  title,
  message,
  error = false,
  onRetry,
}: {
  view: Props["view"];
  title: string;
  message: string;
  error?: boolean;
  onRetry?: () => void;
}) {
  const content = (
    <>
      <h2>{title}</h2>
      <p role={error ? "alert" : "status"}>{message}</p>
      {onRetry ? (
        <button type="button" className="secondary-button" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </>
  );

  return view === "dashboard" ? (
    <div className="dashboard-body">
      <section className={`dashboard-state-banner${error ? " is-error" : ""}`}>
        {content}
      </section>
    </div>
  ) : (
    <section className="executive-page">
      <p className="executive-scope-note">Selected company · INR</p>
      <section className="executive-widget executive-error">{content}</section>
    </section>
  );
}

function MetricCard({
  label,
  metric,
  value,
  count = false,
  detail,
  to,
  variant = "dashboard",
  featured = false,
  tone = "neutral",
  trend,
}: {
  label: string;
  metric: MetricState;
  value?: string | number;
  count?: boolean;
  detail?: string;
  to?: string;
  variant?: "dashboard" | "executive";
  featured?: boolean;
  trend?: number[];
  tone?:
    | "sales"
    | "collections"
    | "receivables"
    | "payables"
    | "overdue"
    | "cash"
    | "neutral";
}) {
  const exact =
    value === undefined
      ? undefined
      : count
        ? String(value)
        : formatIndianRupees(value);
  const shown =
    value === undefined
      ? "Unavailable"
      : count
        ? String(value)
        : formatIndianCompact(value);
  const info = metric.available
    ? detail || comparisonLabel(metric)
    : unavailableReason(metric.reason);
  const className =
    variant === "executive"
      ? "executive-kpi"
      : `stat-card stat-card--${tone}${featured ? " stat-card--featured" : ""}`;
  const executiveChildren = (
    <>
      <span
        className={
          variant === "executive" ? "executive-kpi-label" : "stat-card-label"
        }
      >
        {label}
      </span>
      <strong title={exact ? `Exact value: ${exact}` : undefined}>
        {shown}
      </strong>
      <span
        className={
          variant === "executive"
            ? "executive-delta executive-delta--steady"
            : "stat-card-meta"
        }
        title={!metric.available ? info : undefined}
      >
        {info}
      </span>
      {exact ? <span className="sr-only">Exact value: {exact}</span> : null}
      {to ? (
        <span
          className={
            variant === "executive" ? "executive-kpi-view" : "kpi-view"
          }
        >
          View
        </span>
      ) : null}
    </>
  );
  const dashboardChildren = (
    <>
      <span className="stat-card-header">
        <span className="stat-card-label">{label}</span>
        <MetricCardIcon tone={tone} />
      </span>
      <strong title={exact ? `Exact value: ${exact}` : undefined}>
        {shown}
      </strong>
      {info ? (
        <span
          className="stat-card-meta"
          title={!metric.available ? info : undefined}
        >
          {info}
        </span>
      ) : null}
      {exact ? <span className="sr-only">Exact value: {exact}</span> : null}
      {featured && trend ? <Sparkline values={trend} /> : null}
      {to ? <span className="kpi-view">View</span> : null}
    </>
  );
  const children =
    variant === "executive" ? executiveChildren : dashboardChildren;

  if (to)
    return (
      <Link className={className} to={to}>
        {children}
      </Link>
    );
  return <article className={className}>{children}</article>;
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const width = 120;
  const height = 44;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const coords = values.map((value, index) => {
    const x = (index * width) / (values.length - 1);
    const y = 4 + (1 - (value - min) / range) * (height - 8);
    return [x, y] as const;
  });
  const line = coords
    .map(
      ([x, y], index) =>
        `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`,
    )
    .join(" ");
  const last = coords[coords.length - 1];
  return (
    <svg
      className="stat-card-spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="stat-card-spark-area"
        d={`${line} L${width},${height} L0,${height} Z`}
      />
      <path className="stat-card-spark-line" d={line} />
      <circle
        className="stat-card-spark-dot"
        cx={last[0]}
        cy={last[1]}
        r="2.5"
      />
    </svg>
  );
}

function MetricCardIcon({
  tone,
}: {
  tone: NonNullable<Parameters<typeof MetricCard>[0]["tone"]>;
}) {
  const icons: Record<typeof tone, ReactNode> = {
    sales: (
      <>
        <path d="M7 3.75h7l4 4v12.5H7z" />
        <path d="M14 3.75v4h4M10 12h5m-5 3h5" />
      </>
    ),
    collections: (
      <>
        <rect x="4" y="6" width="16" height="13" rx="2" />
        <path d="M4 9h16M15 13h2" />
        <path d="M7 6V4h10v2" />
      </>
    ),
    receivables: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="15.5" cy="15.5" r="3.5" />
        <path d="M3.5 19v-1.2a5.5 5.5 0 0 1 8.2-4.8" />
        <path d="M15.5 13.5v4m-2-2h4" />
      </>
    ),
    payables: (
      <>
        <path d="M5 7h12a3 3 0 0 1 0 6h-1" />
        <path d="m10 17 4-4-4-4M19 18H7" />
      </>
    ),
    overdue: (
      <>
        <path d="m12 3.5 9 16H3z" />
        <path d="M12 9v4m0 3h.01" />
      </>
    ),
    cash: (
      <>
        <path d="M3 9h18M5 9v10m4-10v10m6-10v10m4-10v10M3 20h18M12 4l9 4H3z" />
      </>
    ),
    neutral: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 7v10m3-7c0-1.2-1.2-2-3-2s-3 .8-3 2 1.2 2 3 2 3 .8 3 2-1.2 2-3 2-3-.8-3-2" />
      </>
    ),
  };

  return (
    <span className="stat-card-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      >
        {icons[tone]}
      </svg>
    </span>
  );
}

type WidgetSize = "full" | "wide" | "half" | "third";

/* ------------------------------------------------------------------ */
/* Welcome banner + stat panels (dashboard view)                       */
/* ------------------------------------------------------------------ */

type StatTone =
  | "sales"
  | "collections"
  | "receivables"
  | "payables"
  | "overdue"
  | "cash"
  | "neutral";

type StatIconName =
  | "sales"
  | "collections"
  | "receivables"
  | "payables"
  | "overdue"
  | "cash"
  | "receipt"
  | "tax"
  | "draft"
  | "pending"
  | "advances"
  | "gst";

type StatTileData = {
  label: string;
  metric: MetricState;
  value?: string | number;
  count?: boolean;
  detail?: string;
  to?: string;
  tone: StatTone;
  icon: StatIconName;
};

const statIcons: Record<StatIconName, ReactNode> = {
  sales: (
    <>
      <path d="M7 3.75h7l4 4v12.5H7z" />
      <path d="M14 3.75v4h4M10 12h5m-5 3h5" />
    </>
  ),
  collections: (
    <>
      <rect x="4" y="6" width="16" height="13" rx="2" />
      <path d="M4 9h16M15 13h2" />
      <path d="M7 6V4h10v2" />
    </>
  ),
  receivables: (
    <>
      <circle cx="9" cy="8" r="3" />
      <circle cx="15.5" cy="15.5" r="3.5" />
      <path d="M3.5 19v-1.2a5.5 5.5 0 0 1 8.2-4.8" />
      <path d="M15.5 13.5v4m-2-2h4" />
    </>
  ),
  payables: (
    <>
      <path d="M5 7h12a3 3 0 0 1 0 6h-1" />
      <path d="m10 17 4-4-4-4M19 18H7" />
    </>
  ),
  overdue: (
    <>
      <path d="m12 3.5 9 16H3z" />
      <path d="M12 9v4m0 3h.01" />
    </>
  ),
  cash: <path d="M3 9h18M5 9v10m4-10v10m6-10v10m4-10v10M3 20h18M12 4l9 4H3z" />,
  receipt: (
    <>
      <path d="M6 3.75h12v16.5l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8.5h6M9 12h6" />
    </>
  ),
  tax: (
    <>
      <path d="M16.5 7.5 7.5 16.5" />
      <circle cx="8" cy="8" r="2" />
      <circle cx="16" cy="16" r="2" />
    </>
  ),
  draft: (
    <>
      <path d="M7 3.75h7l4 4v12.5H7z" />
      <path d="M14 3.75v4h4M9.5 16.5l4.2-4.2 1.5 1.5-4.2 4.2-2 .5z" />
    </>
  ),
  pending: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  advances: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 16V8m-3 3 3-3 3 3" />
    </>
  ),
  gst: (
    <>
      <path d="M4.5 20.25v-10.5L12 4l7.5 5.75v10.5" />
      <path d="M9.5 20.25v-6h5v6" />
    </>
  ),
};

function StatIcon({ name }: { name: StatIconName }) {
  return (
    <span className="dashboard-stat-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
        focusable="false"
      >
        {statIcons[name]}
      </svg>
    </span>
  );
}

function StatTile({
  label,
  metric,
  value,
  count = false,
  detail,
  to,
  tone,
  icon,
}: StatTileData) {
  const exact =
    value === undefined
      ? undefined
      : count
        ? String(value)
        : formatIndianRupees(value);
  const shown =
    value === undefined
      ? "Unavailable"
      : count
        ? String(value)
        : formatIndianCompact(value);
  const info = metric.available
    ? detail || comparisonLabel(metric)
    : unavailableReason(metric.reason);
  const className = `dashboard-stat dashboard-stat--${tone}`;
  const children = (
    <>
      <StatIcon name={icon} />
      <span className="dashboard-stat-text">
        <span className="dashboard-stat-label">{label}</span>
        <strong
          className="dashboard-stat-value"
          title={exact ? `Exact value: ${exact}` : undefined}
        >
          {shown}
        </strong>
        {info ? <span className="sr-only">{info}</span> : null}
        {exact ? <span className="sr-only">Exact value: {exact}</span> : null}
      </span>
    </>
  );

  if (to)
    return (
      <Link className={className} to={to} title={info || undefined}>
        {children}
      </Link>
    );
  return (
    <div className={className} title={info || undefined}>
      {children}
    </div>
  );
}

function StatPanel({
  title,
  icon,
  tiles,
}: {
  title: string;
  icon: "overview" | "analytics" | "invoices";
  tiles: StatTileData[];
}) {
  const id = `dashboard-panel-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className="dashboard-stat-panel" aria-labelledby={id}>
      <h2 id={id}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {icon === "overview" ? (
            <>
              <rect x="3" y="3" width="8" height="8" rx="2.5" />
              <rect x="13" y="3" width="8" height="8" rx="2.5" />
              <rect x="3" y="13" width="8" height="8" rx="2.5" />
              <rect x="13" y="13" width="8" height="8" rx="2.5" />
            </>
          ) : icon === "analytics" ? (
            <>
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <path
                d="M8 16v-4M12 16V8m4 8v-6"
                stroke="var(--color-surface)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <path d="M6 2.75h8.5L19 7.25V19a2.25 2.25 0 0 1-2.25 2.25h-10.5A2.25 2.25 0 0 1 4 19V5a2.25 2.25 0 0 1 2-2.25z" />
              <path
                d="m8.5 14 2.3 2.3 4.7-4.8"
                stroke="var(--color-surface)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </>
          )}
        </svg>
        {title}
      </h2>
      <div className="dashboard-stat-grid">
        {tiles.map((tile) => (
          <StatTile key={tile.label} {...tile} />
        ))}
      </div>
    </section>
  );
}

function greetingFor(hour: number): string {
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function formatBannerDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("weekday")}, ${part("day")} ${part("month")} ${part("year")}`;
}

function formatBannerTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function WelcomeIllustration() {
  return (
    <svg
      className="dashboard-welcome-art"
      viewBox="0 0 260 150"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="130" cy="141" rx="108" ry="6" fill="rgb(0 0 0 / 18%)" />
      <rect
        x="58"
        y="22"
        width="108"
        height="112"
        rx="9"
        fill="#e4d8ff"
        transform="rotate(-7 112 78)"
      />
      <rect x="72" y="12" width="110" height="122" rx="9" fill="#ffffff" />
      <rect x="85" y="26" width="42" height="9" rx="4.5" fill="#7b3fff" />
      <rect x="85" y="46" width="84" height="5" rx="2.5" fill="#d9ccff" />
      <rect x="85" y="59" width="70" height="5" rx="2.5" fill="#d9ccff" />
      <rect x="85" y="72" width="84" height="5" rx="2.5" fill="#d9ccff" />
      <rect x="85" y="85" width="58" height="5" rx="2.5" fill="#d9ccff" />
      <rect x="116" y="104" width="54" height="16" rx="5" fill="#7b3fff" />
      <rect x="124" y="110" width="38" height="4" rx="2" fill="#ffffff" />
      <rect x="12" y="74" width="58" height="50" rx="9" fill="#ffffff" />
      <rect x="22" y="100" width="8" height="16" rx="2" fill="#b79cff" />
      <rect x="35" y="90" width="8" height="26" rx="2" fill="#7b3fff" />
      <rect x="48" y="82" width="8" height="34" rx="2" fill="#b79cff" />
      <ellipse cx="208" cy="124" rx="26" ry="8" fill="#e29a1c" />
      <ellipse cx="208" cy="118" rx="26" ry="8" fill="#ffc14d" />
      <ellipse cx="208" cy="110" rx="26" ry="8" fill="#e29a1c" />
      <ellipse cx="208" cy="104" rx="26" ry="8" fill="#ffc14d" />
      <text
        x="208"
        y="108"
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill="#9a5b00"
      >
        ₹
      </text>
      <circle cx="186" cy="30" r="15" fill="#2fd08a" />
      <path
        d="m179 30 5 5 9-10"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="240" cy="46" r="3.5" fill="rgb(255 255 255 / 70%)" />
      <circle cx="226" cy="22" r="2.5" fill="rgb(255 255 255 / 55%)" />
      <circle cx="30" cy="40" r="3" fill="rgb(255 255 255 / 55%)" />
    </svg>
  );
}

function WelcomeBanner({
  userName,
  companyName,
  data,
}: {
  userName?: string;
  companyName?: string;
  data: DashboardSummary;
}) {
  const now = useClock();
  const name = companyName?.trim() || userName?.trim();
  const draftCount = metricCount(data.metrics.draft_invoices, "invoice_count");
  const subtitle =
    draftCount !== undefined && draftCount > 0
      ? `You have ${draftCount} draft invoice${draftCount === 1 ? "" : "s"} saved that ${draftCount === 1 ? "has" : "have"} to be sent to customers.`
      : `Here is your finance summary as of ${data.meta.as_of_date}.`;

  return (
    <section className="dashboard-welcome" aria-label="Welcome">
      <div className="dashboard-welcome-copy">
        <h2>
          {greetingFor(now.getHours())}
          {name ? `, ${name}` : ""}
        </h2>
        <p>{subtitle}</p>
        <div className="dashboard-welcome-meta">
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M7 2.5v3m10-3v3M3.5 9h17M5.5 4.5h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2z" />
            </svg>
            {formatBannerDate(now)}
          </span>
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5V12l3 2" />
            </svg>
            {formatBannerTime(now)}
          </span>
        </div>
      </div>
      <WelcomeIllustration />
    </section>
  );
}

function DashboardTopLoading() {
  return (
    <>
      <section className="dashboard-welcome" aria-hidden="true">
        <div className="dashboard-welcome-copy">
          <span className="dashboard-welcome-bar" style={{ width: 260 }} />
          <span className="dashboard-welcome-bar" style={{ width: 380 }} />
          <span className="dashboard-welcome-bar" style={{ width: 180 }} />
        </div>
      </section>
      <div className="dashboard-stats" aria-label="Loading finance indicators">
        {[0, 1, 2].map((panel) => (
          <section className="dashboard-stat-panel" key={panel}>
            <span
              className="loading-skeleton"
              style={{
                display: "block",
                width: 150,
                height: 20,
                marginBottom: 22,
              }}
            />
            <div className="dashboard-stat-grid">
              {[0, 1, 2, 3].map((tile) => (
                <div className="dashboard-stat" key={tile}>
                  <span className="dashboard-stat-icon loading-skeleton" />
                  <span className="dashboard-stat-text">
                    <span className="loading-skeleton dashboard-stat-bar" />
                    <span className="loading-skeleton dashboard-stat-bar is-value" />
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

type EmptyIconName = "check" | "people" | "cash" | "activity";

const emptyIcons: Record<EmptyIconName, ReactNode> = {
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.9" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19v-1.2a5.5 5.5 0 0 1 11 0V19zM16 5.3a3 3 0 0 1 0 5.7m1.3 2.4a4.5 4.5 0 0 1 3.2 4.3V19h-3" />
    </>
  ),
  cash: statIcons.cash,
  activity: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
};

type WidgetIconName =
  StatIconName | EmptyIconName | "calendar" | "credit" | "alert" | "list";

const widgetIcons: Record<WidgetIconName, ReactNode> = {
  ...statIcons,
  ...emptyIcons,
  calendar: (
    <>
      <path d="M7 2.5v3m10-3v3M3.5 9h17M5.5 4.5h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2z" />
    </>
  ),
  credit: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 8v8m-3-3 3 3 3-3" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4a5 5 0 0 0-5 5v3l-1.5 3h13L17 12V9a5 5 0 0 0-5-5z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </>
  ),
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
};

function WidgetGlyph({ name }: { name: WidgetIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden="true"
      focusable="false"
    >
      {widgetIcons[name]}
    </svg>
  );
}

/**
 * Empty / unavailable state used inside dashboard widgets.
 * Static on purpose: nothing here is loading, so nothing here spins.
 */
function WidgetEmpty({
  icon,
  title,
  children,
  compact = false,
  positive = false,
  tone,
}: {
  icon: EmptyIconName;
  title: string;
  children?: ReactNode;
  compact?: boolean;
  positive?: boolean;
  tone?: StatTone;
}) {
  const modifiers = `${compact ? " is-compact" : ""}${positive ? " is-positive" : ""}${tone ? ` tone-${tone}` : ""}`;
  return (
    <div className={`widget-empty-state${modifiers}`} role="status">
      <span className="widget-empty-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.6"
          focusable="false"
        >
          {emptyIcons[icon]}
        </svg>
      </span>
      <div className="widget-empty-copy">
        <strong>{title}</strong>
        {children ? <p>{children}</p> : null}
      </div>
    </div>
  );
}

function DashboardWidget({
  title,
  subtitle,
  children,
  size = "full",
  className = "",
  icon,
  tone = "neutral",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  size?: WidgetSize;
  className?: string;
  icon?: WidgetIconName;
  tone?: StatTone;
}) {
  const id = `dashboard-widget-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section
      className={`dashboard-widget dashboard-widget--${size} ${className}`.trim()}
      aria-labelledby={id}
    >
      <div className="widget-heading">
        <div className="widget-heading-main">
          {icon ? (
            <span
              className={`widget-heading-icon tone-${tone}`}
              aria-hidden="true"
            >
              <WidgetGlyph name={icon} />
            </span>
          ) : null}
          <div className="widget-heading-text">
            <h2 id={id}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
        </div>
      </div>
      {children}
    </section>
  );
}

type QuickAction = {
  label: string;
  description: string;
  to: string;
  permission: Permission;
  icon: "document" | "people" | "box" | "send" | "download" | "journal";
  tone: "purple" | "teal" | "green" | "orange" | "charcoal" | "blue";
};

const quickActions: QuickAction[] = [
  {
    label: "Create Invoice",
    description: "Generate a new invoice",
    to: "/invoices/new?type=sales_invoice",
    permission: "sales.manage",
    icon: "document",
    tone: "purple",
  },
  {
    label: "Add Customer",
    description: "Create a customer record",
    to: "/masters/parties/new",
    permission: "party.manage",
    icon: "people",
    tone: "teal",
  },
  {
    label: "Add Product",
    description: "Add an item to the catalog",
    to: "/masters/items/new",
    permission: "product.manage",
    icon: "box",
    tone: "green",
  },
  {
    label: "Create Proforma Invoice",
    description: "Create a non-tax proforma",
    to: "/invoices/new?type=sales_proforma",
    permission: "sales.manage",
    icon: "send",
    tone: "orange",
  },
  {
    label: "Journal Vouchers",
    description: "Create an accounting entry",
    to: "/accounting/journals/new",
    permission: "accounting.manage",
    icon: "journal",
    tone: "blue",
  },
  {
    label: "Export Data",
    description: "Download party and item records",
    to: "/masters/data-exchange",
    permission: "data_exchange.view",
    icon: "download",
    tone: "charcoal",
  },
];

function QuickActionIcon({ name }: { name: QuickAction["icon"] }) {
  const paths: Record<QuickAction["icon"], ReactNode> = {
    document: (
      <>
        <path d="M7 3.75h7l4 4v12.5H7z" />
        <path d="M14 3.75v4h4M10 12h5m-5 3h5" />
      </>
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 19v-1.2a5.5 5.5 0 0 1 11 0V19zM16 5.3a3 3 0 0 1 0 5.7m1.3 2.4a4.5 4.5 0 0 1 3.2 4.3V19h-3" />
      </>
    ),
    box: (
      <>
        <path d="m12 3.5 8 4.3v8.4l-8 4.3-8-4.3V7.8z" />
        <path d="m4.3 7.9 7.7 4.2 7.7-4.2M12 12.1v8.1m-4-14.5 8 4.3v4.4l-4 2.2-4-2.2z" />
      </>
    ),
    send: (
      <>
        <path d="m3.5 11 17-7-6.5 17-3.1-7.4z" />
        <path d="m10.9 13.6 4.3-4.3" />
      </>
    ),
    download: (
      <>
        <path d="M12 3.5v11m-4-4 4 4 4-4M5 16v4h14v-4" />
      </>
    ),
    journal: (
      <>
        <rect x="5" y="3.5" width="14" height="17" rx="2" />
        <path d="M8.5 8h7m-7 4h7m-7 4h4" />
        <path d="M8 3.5v17" />
      </>
    ),
  };

  return (
    <svg
      className="quick-action-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

function QuickActions({
  permissions,
  permissionsAvailable,
}: {
  permissions: Permission[];
  permissionsAvailable: boolean;
}) {
  if (!permissionsAvailable) return null;
  const availableActions = quickActions.filter((action) =>
    can(action.permission, permissions),
  );
  if (availableActions.length === 0) return null;

  return (
    <DashboardWidget
      title="Quick Actions"
      subtitle="Shortcuts for your role"
      size="third"
      className="dashboard-quick-actions"
    >
      <nav className="quick-actions-list" aria-label="Quick actions">
        {availableActions.map((action) => (
          <Link
            className={`quick-action quick-action--${action.tone}`}
            key={action.label}
            to={action.to}
          >
            <span className="quick-action-icon-wrap">
              <QuickActionIcon name={action.icon} />
            </span>
            <span className="quick-action-copy">
              <strong>{action.label}</strong>
              <span>{action.description}</span>
            </span>
            <span className="quick-action-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        ))}
      </nav>
    </DashboardWidget>
  );
}

function DashboardTopCustomers({
  metric,
  canViewCustomers,
  receivablesTotal,
}: {
  metric: DashboardSummaryMetrics["top_customers"];
  canViewCustomers: boolean;
  receivablesTotal?: number;
}) {
  if (!metric.available) {
    return <UnavailableWidget metric={metric} />;
  }
  if (metric.value.length === 0) {
    return (
      <WidgetEmpty
        icon="people"
        title="No customers have an outstanding balance."
      >
        Customers with open invoices are ranked here.
      </WidgetEmpty>
    );
  }

  const customers = [...metric.value]
    .sort(
      (left, right) =>
        Number(right.outstanding_amount) - Number(left.outstanding_amount),
    )
    .slice(0, 5);
  const maximum = Math.max(
    ...customers.map((customer) => Number(customer.outstanding_amount)),
  );
  // A lone bar at 100% says nothing, so the comparison bar needs 2+ customers.
  const showMeter = customers.length > 1 && maximum > 0;

  return (
    <div className="dashboard-top-customers">
      <ol>
        {customers.map((customer, index) => {
          const initials = customer.name
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join("");
          const share = showMeter
            ? (Number(customer.outstanding_amount) / maximum) * 100
            : 0;
          const invoiceCount = customer.invoice_count;
          const receivableShare =
            receivablesTotal && receivablesTotal > 0
              ? formatShare(
                  Number(customer.outstanding_amount),
                  receivablesTotal,
                )
              : undefined;
          const detail = [
            invoiceCount !== undefined
              ? `${invoiceCount} ${invoiceCount === 1 ? "invoice" : "invoices"}`
              : undefined,
            receivableShare ? `${receivableShare} of receivables` : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          const row = (
            <>
              <span
                className={`dashboard-customer-avatar avatar-${index % 5}`}
                aria-hidden="true"
              >
                {initials || "?"}
                <i className="dashboard-customer-rank">{index + 1}</i>
              </span>
              <span className="dashboard-customer-copy">
                <strong title={customer.name}>{customer.name}</strong>
                {detail ? <span>{detail}</span> : null}
                {showMeter ? (
                  <span className="dashboard-customer-meter" aria-hidden="true">
                    <span style={{ width: `${Math.max(share, 2)}%` }} />
                  </span>
                ) : null}
              </span>
              <strong className="dashboard-customer-amount">
                {formatIndianRupees(customer.outstanding_amount)}
              </strong>
            </>
          );

          return (
            <li key={customer.party_id}>
              {canViewCustomers ? (
                <Link
                  className="dashboard-customer-row"
                  to={`/masters/parties/${customer.party_id}`}
                  aria-label={`${customer.name}. Outstanding: ${formatIndianRupees(customer.outstanding_amount)}. Rank ${customer.rank}`}
                >
                  {row}
                </Link>
              ) : (
                <div className="dashboard-customer-row">{row}</div>
              )}
            </li>
          );
        })}
      </ol>
      {canViewCustomers ? (
        <Link className="dashboard-customer-all" to="/masters/parties">
          View all customers
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            aria-hidden="true"
            focusable="false"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </Link>
      ) : null}
    </div>
  );
}

function UnavailableWidget({ metric }: { metric: MetricState }) {
  if (metric.available) {
    return (
      <p className="widget-empty" role="status">
        No items for this period.
      </p>
    );
  }
  return (
    <p className="widget-empty" role="status">
      {unavailableReason(metric.reason)}
    </p>
  );
}

function formatShare(amount: number, total: number): string {
  if (amount <= 0 || total <= 0) return "0%";
  const share = (amount / total) * 100;
  return share < 1 ? "<1%" : `${Math.round(share)}%`;
}

function AgingTable({
  rows,
  metric,
  title,
  emptyMessage = "No outstanding invoices in this aging view.",
  emptyDetail,
  unit = "invoice",
}: {
  rows?: AgingRow[];
  metric: MetricState;
  title: string;
  emptyMessage?: string;
  emptyDetail?: string;
  unit?: "invoice" | "bill";
}) {
  if (!metric.available || !rows) return <UnavailableWidget metric={metric} />;
  const amountByBucket = new Map(rows.map((row) => [row.bucket, row.amount]));
  const countByBucket = new Map(
    rows.map((row) => [row.bucket, row.invoice_count]),
  );
  const total = addMoney(...rows.map((row) => row.amount));
  const totalValue = Number(total);
  if (rows.length === 0 || totalValue === 0) {
    return (
      <WidgetEmpty icon="check" title={emptyMessage} positive>
        {emptyDetail}
      </WidgetEmpty>
    );
  }

  const totalCount = rows.reduce((sum, row) => sum + row.invoice_count, 0);
  const currentAmount = Number(amountByBucket.get("current") ?? 0);
  const overdueAmount = Math.max(0, totalValue - currentAmount);

  return (
    <div className="ageing-panel">
      <div className="ageing-summary">
        <span className="ageing-summary-main">
          <span className="ageing-summary-label">Total outstanding</span>
          <strong className="ageing-summary-value">
            {formatIndianRupees(total)}
          </strong>
        </span>
        <span className="ageing-summary-chips">
          <span className="ageing-chip">
            {totalCount} open {unit}
            {totalCount === 1 ? "" : "s"}
          </span>
          <span
            className={`ageing-chip ${overdueAmount > 0 ? "is-warn" : "is-good"}`}
          >
            {overdueAmount > 0
              ? `${formatShare(overdueAmount, totalValue)} past due`
              : "Nothing past due"}
          </span>
        </span>
      </div>
      <div
        className="ageing-bar"
        role="img"
        aria-label={`${title} distribution: ${agingBuckets
          .map(
            ({ key, label }) =>
              `${label} ${formatIndianRupees(amountByBucket.get(key) ?? "0")}`,
          )
          .join(", ")}`}
      >
        {agingBuckets.map(({ key, label }, index) => {
          const amount = amountByBucket.get(key) ?? "0";
          const width = Math.max(0, (Number(amount) / totalValue) * 100);
          if (width === 0) return null;
          return (
            <span
              key={key}
              className={`ageing-segment ageing-${index}`}
              style={{ width: `${width}%` }}
              title={`${label}: ${formatIndianRupees(amount)}`}
            />
          );
        })}
      </div>
      <div
        className="data-table-wrap"
        role="region"
        aria-label={`${title} table`}
        tabIndex={0}
      >
        <table className="dashboard-table ageing-table">
          <caption className="sr-only">{title} by due period</caption>
          <thead>
            <tr>
              <th scope="col">Age</th>
              <th scope="col" className="amount">
                {unit === "bill" ? "Bills" : "Invoices"}
              </th>
              <th scope="col" className="amount">
                Amount
              </th>
              <th scope="col" className="ageing-share">
                <span className="sr-only">Share of total</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {agingBuckets.map(({ key, label }, index) => {
              const amount = amountByBucket.get(key) ?? "0";
              const amountValue = Number(amount);
              const width =
                amountValue > 0
                  ? Math.max(2, (amountValue / totalValue) * 100)
                  : 0;
              return (
                <tr
                  key={key}
                  className={amountValue === 0 ? "is-zero" : undefined}
                >
                  <th scope="row">
                    <i
                      className={`ageing-dot ageing-${index}`}
                      aria-hidden="true"
                    />
                    {label}
                  </th>
                  <td className="amount">{countByBucket.get(key) ?? 0}</td>
                  <td className="amount">{formatIndianRupees(amount)}</td>
                  <td className="ageing-share">
                    <span className="ageing-share-inner">
                      <span className="ageing-meter" aria-hidden="true">
                        <span
                          className={`ageing-${index}`}
                          style={{ width: `${width}%` }}
                        />
                      </span>
                      <span className="ageing-percent">
                        {formatShare(amountValue, totalValue)}
                      </span>
                    </span>
                  </td>
                </tr>
              );
            })}
            <tr className="is-total">
              <th scope="row">Total</th>
              <td className="amount">{totalCount}</td>
              <td className="amount">{formatIndianRupees(total)}</td>
              <td className="ageing-share" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PayablesAgingView({
  companyId,
  asOfDate,
  rows,
  metric,
}: {
  companyId: string;
  asOfDate: string;
  rows?: AgingRow[];
  metric: MetricState;
}) {
  const [drilldownResult, setDrilldownResult] = useState<{
    key: string;
    rows: Array<{
      id: string;
      number: string;
      balance: string;
      bucket?: string;
    }>;
  } | null>(null);
  const hasBalance = Boolean(
    rows &&
    rows.length > 0 &&
    Number(addMoney(...rows.map((row) => row.amount))) !== 0,
  );
  const drilldownKey = JSON.stringify([companyId, asOfDate]);
  const currentDrilldown =
    drilldownResult?.key === drilldownKey ? drilldownResult.rows : [];
  const drilldownLoading =
    metric.available && hasBalance && drilldownResult?.key !== drilldownKey;

  useEffect(() => {
    if (!metric.available || !hasBalance) return;
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) =>
        source.outstanding(
          companyId,
          { direction: "payable", as_of_date: asOfDate, per_page: "5" },
          controller.signal,
        ),
      )
      .then((result) =>
        setDrilldownResult({
          key: drilldownKey,
          rows: result.data.slice(0, 5).map((row) => ({
            id: String(row.document_id ?? row.invoice_id ?? row.id ?? ""),
            number:
              row.document_number ??
              row.number ??
              (row.id !== undefined ? `#${row.id}` : "Payable"),
            balance: row.balance ?? row.grand_total ?? row.total ?? "0.00",
            bucket: row.aging_bucket,
          })),
        }),
      )
      .catch(() => {
        if (!controller.signal.aborted) {
          setDrilldownResult({ key: drilldownKey, rows: [] });
        }
      });
    return () => controller.abort();
  }, [asOfDate, companyId, drilldownKey, hasBalance, metric.available]);

  return (
    <>
      <AgingTable
        title="Payables ageing"
        unit="bill"
        rows={rows}
        metric={metric}
        emptyMessage="No outstanding payables in this aging view."
        emptyDetail={`You have no open bills as of ${asOfDate}.`}
      />
      {hasBalance && drilldownLoading ? (
        <p className="payables-open-status">Loading payable invoices…</p>
      ) : hasBalance && currentDrilldown.length > 0 ? (
        <section className="payables-open" aria-label="Open payable invoices">
          <h3>Open invoices</h3>
          <ul>
            {currentDrilldown.map((row) => (
              <li key={`${row.id}-${row.number}`}>
                <span>{row.number}</span>
                <strong>{formatIndianRupees(row.balance)}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function NeedsAttentionView({
  metrics,
  canViewInvoices,
}: {
  metrics: DashboardSummaryMetrics;
  canViewInvoices: boolean;
}) {
  const items: Array<{
    label: string;
    hint: string;
    value: string;
    tone: "amber" | "purple" | "blue";
    icon: WidgetIconName;
    to: string;
  }> = [
    {
      label: "Pending approvals",
      hint: "Waiting for a decision",
      value: metrics.pending_approvals.available
        ? String(metricCount(metrics.pending_approvals))
        : "—",
      tone: "amber",
      icon: "pending",
      to: "/invoices?status=draft&attention=pending-approval",
    },
    {
      label: "Draft invoices",
      hint: "Saved, not yet sent to customers",
      value: metrics.draft_invoices.available
        ? String(metricCount(metrics.draft_invoices, "invoice_count"))
        : "—",
      tone: "purple",
      icon: "draft",
      to: "/invoices?status=draft",
    },
    {
      label: "Invoices without due date",
      hint: "Aged from the document date",
      value: metrics.receivables_no_due_date.available
        ? String(metrics.receivables_no_due_date.value.invoice_count)
        : "—",
      tone: "blue",
      icon: "calendar",
      to: "/invoices?status=issued&attention=no-due-date",
    },
  ];
  const allClear = items.every((item) => item.value === "0");

  return (
    <>
      <ul className="attention-list">
        {items.map((item) => (
          <li
            className={`attention-row is-${item.tone}${
              Number(item.value) > 0 ? " is-active" : ""
            }${canViewInvoices ? " is-clickable" : ""}`}
            key={item.label}
          >
            {canViewInvoices ? (
              <Link className="attention-row-link" to={item.to}>
                <span className="attention-icon" aria-hidden="true">
                  <WidgetGlyph name={item.icon} />
                </span>
                <span className="attention-copy">
                  <span className="attention-label">{item.label}</span>
                  <span className="attention-hint">{item.hint}</span>
                </span>
                <strong className="attention-count">{item.value}</strong>
              </Link>
            ) : (
              <>
                <span className="attention-icon" aria-hidden="true">
                  <WidgetGlyph name={item.icon} />
                </span>
                <span className="attention-copy">
                  <span className="attention-label">{item.label}</span>
                  <span className="attention-hint">{item.hint}</span>
                </span>
                <strong className="attention-count">{item.value}</strong>
              </>
            )}
          </li>
        ))}
      </ul>
      {allClear ? (
        <p className="attention-clear" role="status">
          <WidgetGlyph name="check" />
          Everything is up to date.
        </p>
      ) : null}
    </>
  );
}

function cashFlowAmount(
  amount: DashboardCashFlowBucket["money_in"],
): string | undefined {
  return amount.available ? (amount.value ?? undefined) : undefined;
}

function CashFlowView({
  metric,
  currency,
  fromDate,
  toDate,
}: {
  metric: DashboardSummaryMetrics["cash_flow"];
  currency: string;
  fromDate: string;
  toDate: string;
}) {
  if (!metric.available) {
    if (metric.reason === "not_supported") {
      return (
        <WidgetEmpty icon="cash" title="Not available" compact tone="cash">
          The cash flow feed is not supported yet.
        </WidgetEmpty>
      );
    }
    return <UnavailableWidget metric={metric} />;
  }
  if (metric.value.length === 0) {
    return (
      <WidgetEmpty
        icon="cash"
        title="No cash flow data for this period"
        compact
        tone="cash"
      >
        No money-in or money-out data was returned for the selected period.
      </WidgetEmpty>
    );
  }

  const rows = metric.value.map((bucket) => ({
    ...bucket,
    label: trendLabel(bucket.period_start, bucket.period_end),
    moneyIn: cashFlowAmount(bucket.money_in),
    moneyOut: cashFlowAmount(bucket.money_out),
  }));
  const amounts = rows
    .flatMap((row) => [row.moneyIn, row.moneyOut])
    .filter((amount): amount is string => amount !== undefined)
    .map(Number)
    .filter(Number.isFinite);
  const maximum = Math.max(0, ...amounts.map(Math.abs));
  const baseline = 104;
  const chartHeight = 62;
  const slotWidth = 760 / rows.length;
  const barWidth = Math.min(20, slotWidth * 0.32);
  const barHeight = (amount: string | undefined) => {
    if (amount === undefined || maximum === 0) return 0;
    const numericAmount = Number(amount);
    return Number.isFinite(numericAmount)
      ? (Math.abs(numericAmount) / maximum) * chartHeight
      : 0;
  };
  const barY = (amount: string | undefined, height: number) =>
    amount !== undefined && Number(amount) < 0 ? baseline : baseline - height;

  return (
    <div className="dashboard-cash-flow">
      <p className="dashboard-cash-flow-period">
        {currency} · {fromDate} to {toDate}
      </p>
      <div className="dashboard-cash-flow-legend" aria-label="Cash flow legend">
        <span>
          <i className="cash-flow-swatch money-in" aria-hidden="true" />
          Money in
        </span>
        <span>
          <i className="cash-flow-swatch money-out" aria-hidden="true" />
          Money out
        </span>
      </div>
      <svg
        className="dashboard-cash-flow-chart"
        viewBox="0 0 800 180"
        role="img"
        aria-label={`Money in and money out by period, ${currency}, ${fromDate} to ${toDate}`}
      >
        <line
          className="cash-flow-baseline"
          x1="20"
          x2="780"
          y1={baseline}
          y2={baseline}
        />
        {rows.map((row, index) => {
          const center = 20 + slotWidth * (index + 0.5);
          const inHeight = barHeight(row.moneyIn);
          const outHeight = barHeight(row.moneyOut);
          const labelEvery = Math.max(1, Math.ceil(rows.length / 10));
          return (
            <g key={`${row.period_start}-${row.period_end}`}>
              {row.moneyIn !== undefined ? (
                <rect
                  className="cash-flow-bar money-in"
                  x={center - barWidth - 1}
                  y={barY(row.moneyIn, inHeight)}
                  width={barWidth}
                  height={inHeight}
                  rx="2"
                />
              ) : null}
              {row.moneyOut !== undefined ? (
                <rect
                  className="cash-flow-bar money-out"
                  x={center + 1}
                  y={barY(row.moneyOut, outHeight)}
                  width={barWidth}
                  height={outHeight}
                  rx="2"
                />
              ) : null}
              {index % labelEvery === 0 || index === rows.length - 1 ? (
                <text className="cash-flow-date-label" x={center} y="160">
                  {row.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="dashboard-cash-flow-table-wrap">
        <table
          className="dashboard-cash-flow-table"
          aria-label="Cash flow details"
        >
          <thead>
            <tr>
              <th scope="col">Period</th>
              <th scope="col">Money in</th>
              <th scope="col">Money out</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.period_start}-${row.period_end}`}>
                <th scope="row">
                  {row.period_start} to {row.period_end}
                </th>
                <td>
                  {row.moneyIn === undefined
                    ? "Not available"
                    : formatIndianRupees(row.moneyIn)}
                </td>
                <td>
                  {row.moneyOut === undefined
                    ? "Not available"
                    : formatIndianRupees(row.moneyOut)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function safeActivityText(value: unknown): string | undefined {
  const safeString = (candidate: unknown): string | undefined => {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return String(candidate);
    }
    if (typeof candidate !== "string") return undefined;
    const text = Array.from(candidate, (character) => {
      const code = character.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159) ? " " : character;
    })
      .join("")
      .trim();
    return text ? text.slice(0, 120) : undefined;
  };

  const primitive = safeString(value);
  if (primitive) return primitive;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  return ["display_name", "name", "label", "reference", "number"]
    .map((key) => safeString(record[key]))
    .find((text) => text !== undefined);
}

const activityActionLabels: Record<string, string> = {
  approved: "Approved",
  cancelled: "Cancelled",
  completed: "Completed",
  created: "Created",
  deleted: "Deleted",
  issued: "Issued",
  paid: "Payment recorded",
  rejected: "Rejected",
  sent: "Sent",
  updated: "Updated",
};

const activityOutcomeLabels: Record<string, string> = {
  approved: "Approved",
  completed: "Completed",
  failed: "Failed",
  pending: "Pending",
  rejected: "Rejected",
  success: "Successful",
  succeeded: "Successful",
};

function activityLabel(event: DashboardRecentActivityEvent): string {
  const label = safeActivityText(event.label);
  if (label) return label;
  const action =
    safeActivityText(event.action) ?? safeActivityText(event.event_type);
  const actionKey = action
    ?.split(/[.:/]/)
    .pop()
    ?.toLowerCase()
    .replace(/[\s-]+/g, "_");
  return (actionKey && activityActionLabels[actionKey]) || "Activity updated";
}

function ActivityView({
  metric,
}: {
  metric: DashboardSummaryMetrics["recent_activity"];
}) {
  if (!metric.available) {
    if (metric.reason === "not_supported") {
      return (
        <WidgetEmpty icon="activity" title="Not available" compact tone="sales">
          The recent activity feed is not supported yet.
        </WidgetEmpty>
      );
    }
    return <UnavailableWidget metric={metric} />;
  }
  if (metric.value.length === 0) {
    return (
      <WidgetEmpty
        icon="activity"
        title="No recent activity"
        compact
        tone="sales"
      >
        No activity for this period.
      </WidgetEmpty>
    );
  }

  return (
    <ol
      className="dashboard-recent-activity"
      aria-label="Recent activity events"
    >
      {metric.value.map((event, index) => {
        const actor = safeActivityText(event.actor);
        const subject =
          safeActivityText(event.subject) ??
          safeActivityText(event.source_type);
        const reference =
          safeActivityText(event.reference) ??
          safeActivityText(event.source_id);
        const timestamp =
          safeActivityText(event.timestamp) ??
          safeActivityText(event.event_at) ??
          safeActivityText(event.occurred_at);
        const formattedTimestamp = timestamp
          ? formatFinanceDateTime(timestamp)
          : null;
        const outcomeKey = safeActivityText(event.outcome)?.toLowerCase();
        const outcome =
          outcomeKey === undefined
            ? undefined
            : activityOutcomeLabels[outcomeKey];
        const eventKey =
          event.id === undefined
            ? `${timestamp ?? "activity"}-${index}`
            : String(event.id);
        return (
          <li key={eventKey}>
            <div className="recent-activity-copy">
              <strong>{activityLabel(event)}</strong>
              {subject ? <span>{subject}</span> : null}
              {reference ? (
                <span className="recent-activity-reference">
                  Reference {reference}
                </span>
              ) : null}
              {actor ? (
                <span className="recent-activity-actor">By {actor}</span>
              ) : null}
            </div>
            <div className="recent-activity-meta">
              {formattedTimestamp && timestamp ? (
                <time dateTime={timestamp}>{formattedTimestamp}</time>
              ) : null}
              {outcome ? (
                <span className="recent-activity-outcome">{outcome}</span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FinanceMetricsTable({
  metrics,
}: {
  metrics: DashboardSummaryMetrics;
}) {
  const tax = metrics.tax_collected;
  const taxAmount = tax.available
    ? addMoney(tax.value.cgst, tax.value.sgst, tax.value.igst, tax.value.cess)
    : undefined;
  const taxDetail = tax.available
    ? `CGST ${formatIndianRupees(tax.value.cgst)} · SGST ${formatIndianRupees(tax.value.sgst)} · IGST ${formatIndianRupees(tax.value.igst)} · Cess ${formatIndianRupees(tax.value.cess)}`
    : undefined;
  const items = [
    {
      label: "Tax on sales",
      metric: tax,
      amount: taxAmount,
      note: taxDetail,
      icon: "tax" as const,
      tone: "overdue" as const,
    },
    {
      label: "Total invoiced",
      metric: metrics.total_invoiced,
      amount: metricAmount(metrics.total_invoiced),
      icon: "receipt" as const,
      tone: "receivables" as const,
    },
    {
      label: "Customer advances",
      metric: metrics.customer_advances,
      amount: metricAmount(metrics.customer_advances),
      icon: "advances" as const,
      tone: "collections" as const,
    },
    {
      label: "Customer credits",
      metric: metrics.customer_credits,
      amount: metricAmount(metrics.customer_credits),
      icon: "credit" as const,
      tone: "payables" as const,
    },
    {
      label: "Receivables without due date",
      metric: metrics.receivables_no_due_date,
      amount: metricAmount(metrics.receivables_no_due_date),
      note: metrics.receivables_no_due_date.available
        ? `${metrics.receivables_no_due_date.value.invoice_count} invoices · document date used for aging`
        : undefined,
      icon: "calendar" as const,
      tone: "cash" as const,
    },
    {
      label: "Draft invoices",
      metric: metrics.draft_invoices,
      amount: metricCount(metrics.draft_invoices, "invoice_count"),
      count: true,
      note: metrics.draft_invoices.available
        ? `${formatIndianRupees(metrics.draft_invoices.value.amount)} in draft value`
        : undefined,
      icon: "draft" as const,
      tone: "sales" as const,
    },
    {
      label: "Pending approvals",
      metric: metrics.pending_approvals,
      amount: metricCount(metrics.pending_approvals),
      count: true,
      icon: "pending" as const,
      tone: "overdue" as const,
    },
    {
      label: "Estimated GST liability",
      metric: metrics.estimated_gst_liability,
      amount: metricAmount(metrics.estimated_gst_liability),
      note: metrics.estimated_gst_liability.available
        ? "Estimate only; not a filing amount."
        : undefined,
      icon: "gst" as const,
      tone: "payables" as const,
    },
  ];

  return (
    <dl className="metric-grid">
      {items.map((item) => {
        const unavailable = item.amount === undefined;
        const zero = !unavailable && Number(item.amount) === 0;
        return (
          <div
            className={`metric-card tone-${item.tone}${zero ? " is-zero" : ""}${unavailable ? " is-unavailable" : ""}`}
            key={item.label}
          >
            <dt>
              <span className="metric-card-icon" aria-hidden="true">
                <WidgetGlyph name={item.icon} />
              </span>
              {item.label}
            </dt>
            <dd className="metric-card-value">
              {item.amount === undefined
                ? "Unavailable"
                : item.count
                  ? item.amount
                  : formatIndianRupees(item.amount)}
            </dd>
            {item.note ? (
              <dd className="metric-card-note">{item.note}</dd>
            ) : null}
            {!item.metric.available ? (
              <dd className="metric-card-note">
                {unavailableReason(item.metric.reason)}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

function FinancialFlowWidget({
  metrics,
  period,
  onPeriodChange,
}: {
  metrics: DashboardSummaryMetrics;
  period: FinancialFlowPeriod;
  onPeriodChange: (period: FinancialFlowPeriod) => void;
}) {
  const rows = getTrendRows(metrics);
  const revenueMetric = metrics.revenue_trend;
  const collectionsMetric = metrics.collections_trend;
  const points = (rows ?? []).map((row, index) => ({
    ...row,
    x: rows && rows.length > 1 ? 64 + (index * 824) / (rows.length - 1) : 476,
  }));
  const maxAmount = Math.max(
    0,
    ...points.flatMap((row) => [
      Number(row.billed_sales),
      Number(row.collections ?? 0),
    ]),
  );
  const chartTop = 34;
  const chartBottom = 284;
  const chartHeight = chartBottom - chartTop;
  const yFor = (amount: string) =>
    chartBottom -
    (maxAmount > 0 ? (Number(amount) / maxAmount) * chartHeight : 0);
  const linePath = (field: "billed_sales" | "collections") => {
    let activeSegment = false;
    return points
      .map((point) => {
        const amount = point[field];
        if (amount === undefined) {
          activeSegment = false;
          return "";
        }
        const command = activeSegment ? "L" : "M";
        activeSegment = true;
        return `${command}${point.x.toFixed(2)},${yFor(amount).toFixed(2)}`;
      })
      .filter(Boolean)
      .join(" ");
  };
  const areaPath = (field: "billed_sales" | "collections") => {
    if (points.length < 2 || points.some((point) => point[field] === undefined))
      return "";
    const line = points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${yFor(point[field] as string).toFixed(2)}`,
      )
      .join(" ");
    const first = points[0].x.toFixed(2);
    const last = points[points.length - 1].x.toFixed(2);
    return `${line} L${last},${chartBottom} L${first},${chartBottom} Z`;
  };
  const [activeIndex, setActiveIndex] = useState(
    Math.max(0, points.length - 1),
  );
  const selectedIndex = Math.min(activeIndex, Math.max(0, points.length - 1));
  const activePoint = points[selectedIndex];
  const xLabelEvery = Math.max(1, Math.ceil(points.length / 9));

  return (
    <section
      className="dashboard-widget dashboard-financial-flow"
      aria-labelledby="dashboard-financial-flow-title"
    >
      <div className="widget-heading financial-flow-heading">
        <div>
          <h2 id="dashboard-financial-flow-title">Financial Flow</h2>
          <p>INR · billed sales and collections</p>
        </div>
        <div
          className="financial-flow-periods"
          role="group"
          aria-label="Financial flow date range"
        >
          {financialFlowPeriods.map((option) => (
            <button
              type="button"
              key={option}
              aria-pressed={period === option}
              title={
                option === "FY"
                  ? "Financial year to date"
                  : option === "1M"
                    ? "Month to date"
                    : `Last ${option}`
              }
              onClick={() => onPeriodChange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {!revenueMetric.available ? (
        <UnavailableWidget metric={revenueMetric} />
      ) : !collectionsMetric.available ? (
        <UnavailableWidget metric={collectionsMetric} />
      ) : !rows?.length ? (
        <p className="widget-empty" role="status">
          No financial flow data is available for this period.
        </p>
      ) : (
        <>
          <div className="financial-flow-legend" aria-label="Chart legend">
            <span>
              <i className="financial-flow-swatch billed" aria-hidden="true" />
              Billed sales
            </span>
            <span>
              <i
                className="financial-flow-swatch collections"
                aria-hidden="true"
              />
              Collections
            </span>
          </div>
          <div className="financial-flow-chart-wrap">
            <svg
              className="financial-flow-chart"
              viewBox="0 0 920 330"
              role="group"
              aria-label="Billed sales and collections over time"
            >
              {[0, 1, 2, 3].map((step) => {
                const y = chartBottom - (step * chartHeight) / 3;
                const value = (maxAmount * step) / 3;
                return (
                  <g key={step}>
                    <line
                      className="financial-flow-gridline"
                      x1="62"
                      x2="890"
                      y1={y}
                      y2={y}
                    />
                    <text
                      className="financial-flow-axis-label"
                      x="52"
                      y={y + 4}
                      textAnchor="end"
                    >
                      {formatIndianCompact(value.toFixed(2))}
                    </text>
                  </g>
                );
              })}
              <line
                className="financial-flow-axis"
                x1="62"
                x2="890"
                y1={chartBottom}
                y2={chartBottom}
              />
              <defs>
                <linearGradient
                  id="dashboard-flow-billed-fill"
                  x1="0"
                  x2="0"
                  y1="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    style={{
                      stopColor: "var(--flow-billed)",
                      stopOpacity: 0.14,
                    }}
                  />
                  <stop
                    offset="100%"
                    style={{ stopColor: "var(--flow-billed)", stopOpacity: 0 }}
                  />
                </linearGradient>
                <linearGradient
                  id="dashboard-flow-collections-fill"
                  x1="0"
                  x2="0"
                  y1="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    style={{
                      stopColor: "var(--flow-collections)",
                      stopOpacity: 0.08,
                    }}
                  />
                  <stop
                    offset="100%"
                    style={{
                      stopColor: "var(--flow-collections)",
                      stopOpacity: 0,
                    }}
                  />
                </linearGradient>
              </defs>
              <path
                className="financial-flow-area"
                fill="url(#dashboard-flow-billed-fill)"
                d={areaPath("billed_sales")}
              />
              <path
                className="financial-flow-area"
                fill="url(#dashboard-flow-collections-fill)"
                d={areaPath("collections")}
              />
              {activePoint ? (
                <line
                  className="financial-flow-guide"
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={chartTop}
                  y2={chartBottom}
                />
              ) : null}
              <path
                className="financial-flow-line billed"
                d={linePath("billed_sales")}
              />
              <path
                className="financial-flow-line collections"
                d={linePath("collections")}
              />
              {points.map((point, index) => (
                <g key={`${point.period_start}-${point.period_end}`}>
                  <circle
                    className="financial-flow-hit-area"
                    cx={point.x}
                    cy={yFor(point.billed_sales)}
                    r="9"
                    tabIndex={0}
                    aria-label={`${trendLabel(point.period_start, point.period_end)} billed sales ${formatIndianRupees(point.billed_sales)}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onFocus={() => setActiveIndex(index)}
                  />
                  <circle
                    className="financial-flow-point billed"
                    cx={point.x}
                    cy={yFor(point.billed_sales)}
                    r={selectedIndex === index ? 4.5 : 2.5}
                    aria-hidden="true"
                  />
                  {point.collections !== undefined ? (
                    <>
                      <circle
                        className="financial-flow-hit-area"
                        cx={point.x}
                        cy={yFor(point.collections)}
                        r="9"
                        tabIndex={0}
                        aria-label={`${trendLabel(point.period_start, point.period_end)} collections ${formatIndianRupees(point.collections)}`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onFocus={() => setActiveIndex(index)}
                      />
                      <circle
                        className="financial-flow-point collections"
                        cx={point.x}
                        cy={yFor(point.collections)}
                        r={selectedIndex === index ? 4.5 : 2.5}
                        aria-hidden="true"
                      />
                    </>
                  ) : null}
                  {index % xLabelEvery === 0 || index === points.length - 1 ? (
                    <text
                      className="financial-flow-axis-label"
                      x={point.x}
                      y="310"
                      textAnchor="middle"
                    >
                      {trendLabel(point.period_start, point.period_end)}
                    </text>
                  ) : null}
                </g>
              ))}
            </svg>
            {activePoint ? (
              <div className="financial-flow-tooltip" role="status">
                <span>
                  {trendLabel(activePoint.period_start, activePoint.period_end)}
                </span>
                <span className="financial-flow-tooltip-primary">
                  <i
                    className="financial-flow-swatch billed"
                    aria-hidden="true"
                  />
                  <span>
                    <small>Billed sales</small>
                    <strong>
                      {formatIndianRupees(activePoint.billed_sales)}
                    </strong>
                  </span>
                </span>
                <span className="financial-flow-tooltip-row">
                  <i
                    className="financial-flow-swatch collections"
                    aria-hidden="true"
                  />
                  Collections
                  <b>
                    {activePoint.collections === undefined
                      ? "Unavailable"
                      : formatIndianRupees(activePoint.collections)}
                  </b>
                </span>
              </div>
            ) : null}
          </div>
          <details className="financial-flow-details">
            <summary>View exact values</summary>
            <div
              className="data-table-wrap"
              role="region"
              aria-label="Financial flow values"
              tabIndex={0}
            >
              <table className="dashboard-table">
                <caption className="sr-only">
                  Exact billed sales and collections by period
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Period</th>
                    <th scope="col" className="amount">
                      Billed sales
                    </th>
                    <th scope="col" className="amount">
                      Collections
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr
                      key={`${point.period_start}-${point.period_end}-values`}
                    >
                      <th scope="row">
                        {point.period_start} – {point.period_end}
                      </th>
                      <td className="amount">
                        {formatIndianRupees(point.billed_sales)}
                      </td>
                      <td className="amount">
                        {point.collections === undefined
                          ? "Unavailable"
                          : formatIndianRupees(point.collections)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <p className="dashboard-summary-note">
            The current backend provides billed-sales and collections trends; it
            does not provide an expense trend.
          </p>
        </>
      )}
    </section>
  );
}

function DashboardPageContent({
  data,
  permissions,
  permissionsAvailable,
  financialFlowPeriod,
  onFinancialFlowPeriodChange,
  userName,
  companyName,
}: {
  userName?: string;
  companyName?: string;
  data: DashboardSummary;
  permissions: Permission[];
  permissionsAvailable: boolean;
  financialFlowPeriod: FinancialFlowPeriod;
  onFinancialFlowPeriodChange: (period: FinancialFlowPeriod) => void;
}) {
  const { metrics } = data;
  const tax = metrics.tax_collected;
  const taxAmount = tax.available
    ? addMoney(tax.value.cgst, tax.value.sgst, tax.value.igst, tax.value.cess)
    : undefined;
  const panels: Array<{
    title: string;
    icon: "overview" | "analytics" | "invoices";
    tiles: StatTileData[];
  }> = [
    {
      title: "Overview",
      icon: "overview",
      tiles: [
        {
          label: "Receivables",
          metric: metrics.receivables,
          value: metricAmount(metrics.receivables),
          detail: metrics.receivables.available
            ? `${metrics.receivables.value.invoice_count} open invoices`
            : undefined,
          tone: "receivables",
          icon: "receivables",
          to: "/invoices",
        },
        {
          label: "Payables",
          metric: metrics.payables,
          value: metricAmount(metrics.payables),
          detail: metrics.payables.available
            ? `${metrics.payables.value.invoice_count} open invoices`
            : undefined,
          tone: "payables",
          icon: "payables",
          to: "/invoices",
        },
        {
          label: "Overdue receivables",
          metric: metrics.overdue_receivables,
          value: metricAmount(metrics.overdue_receivables),
          detail: metrics.overdue_receivables.available
            ? `${metrics.overdue_receivables.value.invoice_count} past-due invoices`
            : undefined,
          tone: "overdue",
          icon: "overdue",
          to: "/invoices",
        },
        {
          label: "Cash position",
          metric: metrics.cash_position,
          value: metricAmount(metrics.cash_position),
          detail: "Cash and bank balances",
          tone: "cash",
          icon: "cash",
        },
      ],
    },
    {
      title: "Sales Analytics",
      icon: "analytics",
      tiles: [
        {
          label: "Billed sales",
          metric: metrics.billed_sales,
          value: metricAmount(metrics.billed_sales),
          detail: "Posted sales · excluding tax",
          tone: "sales",
          icon: "sales",
          to: "/invoices",
        },
        {
          label: "Collections",
          metric: metrics.collections,
          value: metricAmount(metrics.collections),
          detail: "Money received · posted receipts",
          tone: "collections",
          icon: "collections",
          to: "/money/receipts",
        },
        {
          label: "Total invoiced",
          metric: metrics.total_invoiced,
          value: metricAmount(metrics.total_invoiced),
          tone: "receivables",
          icon: "receipt",
        },
        {
          label: "Tax on sales",
          metric: tax,
          value: taxAmount,
          detail: tax.available
            ? `CGST ${formatIndianRupees(tax.value.cgst)} · SGST ${formatIndianRupees(tax.value.sgst)} · IGST ${formatIndianRupees(tax.value.igst)} · Cess ${formatIndianRupees(tax.value.cess)}`
            : undefined,
          tone: "overdue",
          icon: "tax",
        },
      ],
    },
    {
      title: "Invoice Statistics",
      icon: "invoices",
      tiles: [
        {
          label: "Draft invoices",
          metric: metrics.draft_invoices,
          value: metricCount(metrics.draft_invoices, "invoice_count"),
          count: true,
          detail: metrics.draft_invoices.available
            ? `${formatIndianRupees(metrics.draft_invoices.value.amount)} in draft value`
            : undefined,
          tone: "sales",
          icon: "draft",
        },
        {
          label: "Pending approvals",
          metric: metrics.pending_approvals,
          value: metricCount(metrics.pending_approvals),
          count: true,
          tone: "overdue",
          icon: "pending",
        },
        {
          label: "Customer advances",
          metric: metrics.customer_advances,
          value: metricAmount(metrics.customer_advances),
          tone: "collections",
          icon: "advances",
        },
        {
          label: "Estimated GST liability",
          metric: metrics.estimated_gst_liability,
          value: metricAmount(metrics.estimated_gst_liability),
          detail: metrics.estimated_gst_liability.available
            ? "Estimate only; not a filing amount."
            : undefined,
          tone: "payables",
          icon: "gst",
        },
      ],
    },
  ];
  const noDueDate = metrics.receivables_no_due_date;

  return (
    <section className="dashboard-body">
      <WelcomeBanner
        userName={userName}
        companyName={companyName}
        data={data}
      />
      <section
        className="dashboard-stats"
        aria-label="Finance key performance indicators"
      >
        {panels.map((panel) => (
          <StatPanel key={panel.title} {...panel} />
        ))}
      </section>
      <div className="dashboard-layout">
        <FinancialFlowWidget
          metrics={metrics}
          period={financialFlowPeriod}
          onPeriodChange={onFinancialFlowPeriodChange}
        />
        <QuickActions
          permissions={permissions}
          permissionsAvailable={permissionsAvailable}
        />
        <DashboardWidget
          title="Receivables ageing"
          subtitle="Open invoices by days past due"
          icon="receivables"
          tone="receivables"
          size="half"
          className="dashboard-ageing-widget"
        >
          <AgingTable
            title="Receivables ageing"
            rows={getAgingRows(metrics.receivables_aging)}
            metric={metrics.receivables_aging}
            emptyDetail={`Nothing is owed to you as of ${data.meta.as_of_date}.`}
          />
          {noDueDate.available && noDueDate.value.invoice_count > 0 ? (
            <p className="dashboard-summary-note">
              {formatIndianRupees(noDueDate.value.amount)} across{" "}
              {noDueDate.value.invoice_count}{" "}
              {noDueDate.value.invoice_count === 1
                ? "invoice has"
                : "invoices have"}{" "}
              no due date; document date is used for aging.
            </p>
          ) : null}
        </DashboardWidget>
        <DashboardWidget
          title="Payables ageing"
          subtitle="Open bills by days past due"
          icon="payables"
          tone="payables"
          size="half"
          className="dashboard-ageing-widget dashboard-payables-widget"
        >
          <PayablesAgingView
            companyId={data.meta.company_id}
            asOfDate={data.meta.as_of_date}
            rows={getAgingRows(metrics.payables_aging)}
            metric={metrics.payables_aging}
          />
        </DashboardWidget>
        <DashboardWidget
          title="Top Customers"
          subtitle="Ranked by outstanding balance"
          icon="people"
          tone="collections"
          size="half"
          className="dashboard-top-customer-widget"
        >
          <DashboardTopCustomers
            metric={metrics.top_customers}
            canViewCustomers={
              permissionsAvailable && can("party.view", permissions)
            }
            receivablesTotal={
              metrics.receivables.available
                ? Number(metrics.receivables.value.amount)
                : undefined
            }
          />
        </DashboardWidget>
        <DashboardWidget
          title="Needs attention"
          subtitle="Items waiting on you"
          icon="alert"
          tone="overdue"
          size="half"
          className="dashboard-attention-widget"
        >
          <NeedsAttentionView
            metrics={metrics}
            canViewInvoices={
              permissionsAvailable && can("sales.view", permissions)
            }
          />
        </DashboardWidget>
        <DashboardWidget
          title="Cash flow"
          subtitle="Money in and out"
          icon="cash"
          tone="cash"
          size="half"
          className="dashboard-compact-widget"
        >
          <CashFlowView
            metric={metrics.cash_flow}
            currency={data.meta.currency}
            fromDate={data.meta.from_date}
            toDate={data.meta.to_date}
          />
        </DashboardWidget>
        <DashboardWidget
          title="Recent activity"
          subtitle="Recent company activity"
          icon="activity"
          tone="sales"
          size="half"
          className="dashboard-compact-widget"
        >
          <ActivityView metric={metrics.recent_activity} />
        </DashboardWidget>
        <DashboardWidget
          title="Additional finance metrics"
          subtitle="Tax, advances, credits and pending work"
          icon="list"
          tone="neutral"
        >
          <FinanceMetricsTable metrics={metrics} />
        </DashboardWidget>
      </div>
    </section>
  );
}

function trendLabel(start: string, end: string): string {
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    timeZone: "UTC",
  });
  if (start.slice(0, 7) === end.slice(0, 7) && start.slice(8) === "01") {
    return monthLabel.format(startDate);
  }
  if (start === end) return String(startDate.getUTCDate());
  return `${monthLabel.format(startDate)} ${startDate.getUTCDate()}–${endDate.getUTCDate()}`;
}

function ExecutiveTrendChart({
  rows,
  revenueMetric,
  collectionsMetric,
}: {
  rows?: TrendRow[];
  revenueMetric: MetricState;
  collectionsMetric: MetricState;
}) {
  if (!revenueMetric.available)
    return <UnavailableWidget metric={revenueMetric} />;
  if (!collectionsMetric.available)
    return <UnavailableWidget metric={collectionsMetric} />;
  if (!rows?.length) {
    return (
      <p className="widget-empty" role="status">
        No revenue or collections trend data is available for this period.
      </p>
    );
  }

  const maxAmount = Math.max(
    ...rows.flatMap((row) => [
      Number(row.billed_sales),
      Number(row.collections ?? 0),
    ]),
  );
  const chartWidth = Math.max(520, rows.length * 52);
  const step = (chartWidth - 80) / rows.length;

  return (
    <>
      <p className="executive-axis-title">Amount (INR, visual scale)</p>
      <div className="executive-chart-legend" aria-label="Chart legend">
        <span>
          <span className="executive-legend-marker billed" aria-hidden="true" />
          Billed sales
        </span>
        <span>
          <span
            className="executive-legend-marker collections"
            aria-hidden="true"
          />
          Collections
        </span>
      </div>
      <div className="data-table-wrap">
        <svg
          className="executive-chart"
          viewBox={`0 0 ${chartWidth} 250`}
          role="img"
          aria-label="Billed sales and collections by period"
        >
          <defs>
            <pattern
              id="live-billed-sales-pattern"
              width="6"
              height="6"
              patternTransform="rotate(45)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="var(--color-accent-tint)" />
              <rect width="2" height="6" fill="var(--color-accent-strong)" />
            </pattern>
            <pattern
              id="live-collections-pattern"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="var(--color-info-tint)" />
              <circle cx="3" cy="3" r="1.25" fill="var(--color-info)" />
            </pattern>
          </defs>
          {[58, 112, 166].map((y) => (
            <line
              key={y}
              className="executive-gridline"
              x1="42"
              x2={chartWidth - 10}
              y1={y}
              y2={y}
            />
          ))}
          <line
            className="executive-axis"
            x1="42"
            x2={chartWidth - 10}
            y1="220"
            y2="220"
          />
          {rows.map((row, index) => {
            const x = 56 + index * step;
            const salesHeight =
              maxAmount > 0 ? (Number(row.billed_sales) / maxAmount) * 150 : 0;
            const collectionsHeight =
              maxAmount > 0 && row.collections
                ? (Number(row.collections) / maxAmount) * 150
                : 0;
            return (
              <g key={`${row.period_start}-${row.period_end}`}>
                <rect
                  x={x}
                  y={220 - salesHeight}
                  width="14"
                  height={salesHeight}
                  rx="2"
                  fill="url(#live-billed-sales-pattern)"
                />
                {row.collections !== undefined ? (
                  <rect
                    x={x + 18}
                    y={220 - collectionsHeight}
                    width="14"
                    height={collectionsHeight}
                    rx="2"
                    fill="url(#live-collections-pattern)"
                  />
                ) : null}
                <text
                  className="executive-axis-label"
                  x={x + 15}
                  y="238"
                  textAnchor="middle"
                >
                  {trendLabel(row.period_start, row.period_end)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <details className="executive-table-details">
        <summary>View exact values</summary>
        <div
          className="data-table-wrap"
          role="region"
          aria-label="Revenue and collections trend table"
          tabIndex={0}
        >
          <table className="dashboard-table executive-table">
            <caption className="sr-only">
              Exact billed sales and collections by period
            </caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="amount">
                  Billed sales
                </th>
                <th scope="col" className="amount">
                  Collections
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.period_start}-${row.period_end}-table`}>
                  <th scope="row">
                    {row.period_start} – {row.period_end}
                  </th>
                  <td className="amount">
                    {formatIndianRupees(row.billed_sales)}
                  </td>
                  <td className="amount">
                    {row.collections === undefined
                      ? "Unavailable"
                      : formatIndianRupees(row.collections)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="amount">
                  {formatIndianRupees(
                    addMoney(...rows.map((row) => row.billed_sales)),
                  )}
                </td>
                <td className="amount">
                  {rows.some((row) => row.collections === undefined)
                    ? "Unavailable"
                    : formatIndianRupees(
                        addMoney(
                          ...rows.flatMap((row) =>
                            row.collections === undefined
                              ? []
                              : [row.collections],
                          ),
                        ),
                      )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>
    </>
  );
}

function ExecutiveCustomers({ metrics }: { metrics: DashboardSummaryMetrics }) {
  const metric = metrics.top_customers;
  if (!metric.available) return <UnavailableWidget metric={metric} />;
  if (metric.value.length === 0) {
    return (
      <p className="widget-empty" role="status">
        No customers have an outstanding balance.
      </p>
    );
  }
  const customers = [...metric.value].sort(
    (left, right) =>
      Number(right.outstanding_amount) - Number(left.outstanding_amount),
  );
  const maximum = Math.max(
    ...customers.map((customer) => Number(customer.outstanding_amount)),
  );

  return (
    <>
      <ol className="executive-customer-list">
        {customers.slice(0, 5).map((customer) => {
          const width =
            maximum > 0
              ? (Number(customer.outstanding_amount) / maximum) * 100
              : 0;
          return (
            <li key={customer.party_id}>
              <div className="executive-customer-heading">
                <span>{customer.name}</span>
                <strong className="tabular-nums">
                  {formatIndianRupees(customer.outstanding_amount)}
                </strong>
              </div>
              <div
                className="executive-customer-track"
                role="img"
                aria-label={`${customer.name}: ${width.toFixed(0)}% of top outstanding balance`}
              >
                <span style={{ width: `${width}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="executive-widget-total">
        Total receivables:{" "}
        <strong>
          {metrics.receivables.available
            ? formatIndianRupees(metrics.receivables.value.amount)
            : unavailableReason(metrics.receivables.reason)}
        </strong>
      </p>
    </>
  );
}

function ExecutiveDashboardContent({
  data,
  period,
  onPeriodChange,
}: {
  data: DashboardSummary;
  period: ExecutivePeriod;
  onPeriodChange: (period: ExecutivePeriod) => void;
}) {
  const { metrics } = data;
  const cards = [
    {
      label: "Billed sales",
      metric: metrics.billed_sales,
      value: metricAmount(metrics.billed_sales),
      to: "/invoices",
    },
    {
      label: "Collections",
      metric: metrics.collections,
      value: metricAmount(metrics.collections),
      to: "/money/receipts",
    },
    {
      label: "Receivables",
      metric: metrics.receivables,
      value: metricAmount(metrics.receivables),
      to: "/invoices",
    },
    {
      label: "Payables",
      metric: metrics.payables,
      value: metricAmount(metrics.payables),
      to: "/invoices",
    },
    {
      label: "Overdue receivables",
      metric: metrics.overdue_receivables,
      value: metricAmount(metrics.overdue_receivables),
      to: "/invoices",
    },
    {
      label: "Estimated GST liability",
      metric: metrics.estimated_gst_liability,
      value: metricAmount(metrics.estimated_gst_liability),
      detail: metrics.estimated_gst_liability.available
        ? "Estimate only; not a filing amount."
        : undefined,
    },
  ];
  const trendRows = getTrendRows(metrics);
  const yearLabel = data.meta.financial_year?.name ?? "Financial year";

  return (
    <section className="executive-page">
      <p className="executive-scope-note">
        Selected company · {data.meta.currency} · as of {data.meta.as_of_date}
      </p>
      <fieldset className="executive-period-selector">
        <legend>Reporting period</legend>
        <div role="group" aria-label="Executive reporting period">
          {executivePeriods.map((option) => (
            <button
              type="button"
              key={option.value}
              aria-pressed={period === option.value}
              onClick={() => onPeriodChange(option.value)}
            >
              {option.value === "financial-year" ? yearLabel : option.label}
            </button>
          ))}
        </div>
      </fieldset>
      <section className="executive-widget" aria-label="Executive KPIs">
        <div className="executive-kpi-grid">
          {cards.map((card) => (
            <MetricCard key={card.label} {...card} variant="executive" />
          ))}
        </div>
      </section>
      <div className="executive-widget-grid">
        <section
          className="executive-widget executive-trend-widget"
          aria-labelledby="executive-trend-title"
        >
          <h2 id="executive-trend-title">Revenue vs collections</h2>
          <ExecutiveTrendChart
            rows={trendRows}
            revenueMetric={metrics.revenue_trend}
            collectionsMetric={metrics.collections_trend}
          />
        </section>
        <section
          className="executive-widget"
          aria-labelledby="executive-customer-title"
        >
          <h2 id="executive-customer-title">Top customers by outstanding</h2>
          <ExecutiveCustomers metrics={metrics} />
        </section>
        <section
          className="executive-widget executive-compliance-widget"
          id="gst-compliance"
          aria-labelledby="executive-compliance-title"
        >
          <h2 id="executive-compliance-title">Compliance overview</h2>
          <div className="executive-checklist">
            <div className="executive-checklist-row">
              <div>
                <h3>Compliance obligations</h3>
                <p>Authoritative owners, due dates, and filing statuses.</p>
              </div>
              <span className="executive-status">
                {!metrics.compliance_items.available
                  ? "Unavailable"
                  : metrics.compliance_items.value.length
                    ? "Available"
                    : "No obligations"}
              </span>
            </div>
          </div>
          <p className="executive-compliance-note" role="status">
            {metrics.compliance_items.available
              ? metrics.compliance_items.value.length
                ? "Compliance data is available from the backend."
                : "No compliance obligations are due in this period."
              : unavailableReason(metrics.compliance_items.reason)}
            {metrics.estimated_gst_liability.available
              ? " GST liability is an estimate based on available invoice tax totals, not a filing amount."
              : ""}
          </p>
        </section>
      </div>
    </section>
  );
}

function LoadingCards({
  count,
  executive = false,
}: {
  count: number;
  executive?: boolean;
}) {
  return (
    <div
      className={executive ? "executive-kpi-grid" : "workspace-grid"}
      aria-label="Loading finance indicators"
    >
      {Array.from({ length: count }, (_, index) => (
        <article
          className={`${executive ? "executive-kpi" : "stat-card"} skeleton-card`}
          key={index}
        >
          <span className="loading-skeleton skeleton-label" />
          <span className="loading-skeleton skeleton-value" />
          <span className="loading-skeleton skeleton-meta" />
        </article>
      ))}
    </div>
  );
}

function ExecutiveLoading() {
  return (
    <section className="executive-page" aria-busy="true">
      <p className="executive-scope-note">Loading selected company data…</p>
      <fieldset className="executive-period-selector" disabled>
        <legend>Reporting period</legend>
        <div role="group" aria-label="Executive reporting period">
          {executivePeriods.map((option) => (
            <button type="button" key={option.value}>
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      <section className="executive-widget" aria-label="Executive KPIs">
        <LoadingCards count={6} executive />
      </section>
      <div className="executive-widget-grid">
        <section className="executive-widget executive-trend-widget">
          <h2>Revenue vs collections</h2>
          <div className="widget-skeleton" aria-hidden="true">
            <span className="loading-skeleton" />
            <span className="loading-skeleton" />
            <span className="loading-skeleton" />
          </div>
        </section>
        <section className="executive-widget">
          <h2>Top customers by outstanding</h2>
          <div className="widget-skeleton" aria-hidden="true">
            <span className="loading-skeleton" />
            <span className="loading-skeleton" />
            <span className="loading-skeleton" />
          </div>
        </section>
        <section className="executive-widget executive-compliance-widget">
          <h2>Compliance overview</h2>
          <div className="widget-skeleton" aria-hidden="true">
            <span className="loading-skeleton" />
            <span className="loading-skeleton" />
          </div>
        </section>
      </div>
      <p className="sr-only" role="status">
        Loading live executive data.
      </p>
    </section>
  );
}

export function DashboardSummaryView({
  companyId,
  permissions,
  permissionsAvailable,
  view,
  userName,
  companyName,
}: Props) {
  const [period, setPeriod] = useState<ExecutivePeriod>("month");
  const [financialFlowPeriod, setFinancialFlowPeriod] =
    useState<FinancialFlowPeriod>("1M");
  const [submittedFilters, setSubmittedFilters] =
    useState<DashboardSummaryFilters | null>(null);
  const filters = useMemo(() => submittedFilters ?? {}, [submittedFilters]);
  const hasPermission = can("accounting.report.view", permissions);
  const enabled = permissionsAvailable && hasPermission && Boolean(companyId);
  const summary = useDashboardSummary(companyId, filters, enabled);

  if (!companyId) {
    return (
      <DashboardState
        view={view}
        title="Select a company"
        message="Choose a company to load its finance summary."
      />
    );
  }
  if (!permissionsAvailable) {
    return (
      <DashboardState
        view={view}
        title="Checking report access"
        message="The dashboard will load when company permissions are available."
      />
    );
  }
  if (!hasPermission) {
    return (
      <DashboardState
        view={view}
        title="Dashboard access required"
        message="Your company role does not include accounting.report.view."
        error
      />
    );
  }
  if (summary.loading) {
    return view === "executive" ? (
      <ExecutiveLoading />
    ) : (
      <div className="dashboard-body" aria-busy="true">
        <DashboardTopLoading />
        <div className="dashboard-layout">
          {(
            [
              ["Financial Flow", "wide"],
              ["Quick Actions", "third"],
              ["Receivables ageing", "half"],
              ["Payables ageing", "half"],
              ["Top Customers", "half"],
              ["Needs attention", "half"],
              ["Cash flow", "half"],
              ["Recent activity", "half"],
              ["Additional finance metrics", "full"],
            ] as const
          ).map(([title, size]) => (
            <DashboardWidget key={title} title={title} size={size}>
              <div className="widget-skeleton" aria-hidden="true">
                <span className="loading-skeleton" />
                <span className="loading-skeleton" />
                <span className="loading-skeleton" />
              </div>
            </DashboardWidget>
          ))}
        </div>
        <p className="sr-only" role="status">
          Loading live dashboard data.
        </p>
      </div>
    );
  }
  if (summary.error || !summary.data) {
    return (
      <DashboardState
        view={view}
        title={
          view === "executive"
            ? "Executive view unavailable"
            : "Dashboard unavailable"
        }
        message={
          summary.error ??
          "The dashboard summary returned no data. Retry the request."
        }
        error
        onRetry={summary.retry}
      />
    );
  }

  const data = summary.data;
  if (view === "dashboard") {
    function changeFinancialFlowPeriod(nextPeriod: FinancialFlowPeriod) {
      setFinancialFlowPeriod(nextPeriod);
      setSubmittedFilters(getFinancialFlowFilters(nextPeriod, data));
    }

    return (
      <DashboardPageContent
        userName={userName}
        companyName={companyName}
        data={data}
        permissions={permissions}
        permissionsAvailable={permissionsAvailable}
        financialFlowPeriod={financialFlowPeriod}
        onFinancialFlowPeriodChange={changeFinancialFlowPeriod}
      />
    );
  }

  function changePeriod(nextPeriod: ExecutivePeriod) {
    setPeriod(nextPeriod);
    setSubmittedFilters(getPeriodFilters(nextPeriod, data));
  }

  return (
    <ExecutiveDashboardContent
      data={data}
      period={period}
      onPeriodChange={changePeriod}
    />
  );
}
