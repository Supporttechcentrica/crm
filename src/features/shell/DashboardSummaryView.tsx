import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import {
  addMoney,
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import {
  getFinancialYearsDataSource,
  type FinancialYear,
} from "../admin/financialYearsDataSource";
import type {
  DashboardRecentActivityEvent,
  DashboardSummary,
  DashboardSummaryFilters,
  DashboardSummaryMetrics,
} from "./dashboardSummaryDataSource";
import { useDashboardSummary } from "./useDashboardSummary";
import { useRecentActivity } from "./useRecentActivity";
import {
  useRecentInvoices,
  type RecentInvoiceStatus,
} from "./useRecentInvoices";
import { getPaymentDataSource } from "../payments/paymentDataSource";
import "../prototypes/executive.css";
import "./dashboard.css";
import "./dashboard-motion.css";
import "./dashboard-widgets-pro.css";
import { useDashboardFx } from "./useDashboardFx";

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

const ACTIVITY_ROUTE: string | undefined = undefined;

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
      <div
        className="ov-grid dashboard-stats--loading"
        aria-label="Loading finance indicators"
      >
        <section className="dashboard-revenue-card" aria-hidden="true">
          <span className="loading-skeleton dashboard-revenue-skeleton" />
          <span className="loading-skeleton dashboard-revenue-skeleton is-value" />
          <span className="loading-skeleton dashboard-revenue-skeleton" />
        </section>
        <section className="dashboard-invoice-overview" aria-hidden="true">
          <span className="loading-skeleton dashboard-overview-skeleton" />
          <span className="loading-skeleton dashboard-overview-skeleton is-total" />
          <div className="dashboard-overview-grid">
            {[0, 1, 2, 3].map((tile) => (
              <span
                className="loading-skeleton dashboard-overview-skeleton"
                key={tile}
              />
            ))}
          </div>
        </section>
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
    description: "Generate New Invoice",
    to: "/invoices/new?type=sales_invoice",
    permission: "sales.manage",
    icon: "document",
    tone: "purple",
  },
  {
    label: "Add Customer",
    description: "New Customer Entry",
    to: "/masters/customers/new",
    permission: "party.manage",
    icon: "people",
    tone: "teal",
  },
  {
    // TODO: point this at your real "new item" route + permission.
    label: "Add Product",
    description: "Add to Catalog",
    to: "/masters/items/new",
    permission: "sales.manage",
    icon: "box",
    tone: "green",
  },
  {
    label: "Create Proforma Invoice",
    description: "Add Proforma Invoice",
    to: "/invoices/new?type=sales_proforma",
    permission: "sales.manage",
    icon: "send",
    tone: "orange",
  },
  {
    label: "Export Data",
    description: "Download Reports",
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

function ArrowGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.2"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

/** Card shell shared by the Top Customers / Recent Activity / Quick Actions row. */
function DxCard({
  title,
  to,
  className = "",
  children,
}: {
  title: string;
  to?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = `dx-card-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className={`dx-card ${className}`.trim()} aria-labelledby={id}>
      <header className="dx-card-head">
        <h2 id={id}>{title}</h2>
        {to ? (
          <Link className="dx-card-arrow" to={to} aria-label={`Open ${title}`}>
            <ArrowGlyph />
          </Link>
        ) : null}
      </header>
      {children}
    </section>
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
    <DxCard title="Quick Actions" className="dx-card--actions">
      <nav className="dx-quick-list" aria-label="Quick actions">
        {availableActions.map((action) => (
          <Link
            className={`dx-quick dx-quick--${action.tone}`}
            key={action.label}
            to={action.to}
          >
            <span className="dx-quick-icon">
              <QuickActionIcon name={action.icon} />
            </span>
            <span className="dx-quick-copy">
              <strong>{action.label}</strong>
              <span>{action.description}</span>
            </span>
            <span className="dx-quick-arrow">
              <ArrowGlyph />
            </span>
          </Link>
        ))}
      </nav>
    </DxCard>
  );
}

function DashboardTopCustomers({
  metric,
  canViewCustomers,
}: {
  metric: DashboardSummaryMetrics["top_customers"];
  canViewCustomers: boolean;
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

  return (
    <ol className="dx-customers">
      {customers.map((customer, index) => {
        const count = customer.invoice_count;
        const row = (
          <>
            <span className="dx-customer-avatar" aria-hidden="true">
              {initialsOf(customer.name)}
            </span>
            <span className="dx-customer-copy">
              <strong title={customer.name}>{customer.name}</strong>
              <span
                title={`Exact value: ${formatIndianRupees(customer.outstanding_amount)}`}
              >
                Outstanding : {formatIndianCompact(customer.outstanding_amount)}
              </span>
            </span>
            {count === undefined ? null : (
              <>
                <span className="dx-customer-count">{count}</span>
                <span className="dx-customer-unit">Invoice</span>
              </>
            )}
          </>
        );
        const className = `dx-customer dx-customer--${index % 5}${count === undefined ? " dx-customer--nocount" : ""}`;
        return (
          <li key={customer.party_id}>
            {canViewCustomers ? (
              <Link
                className={className}
                to={`/masters/parties/${customer.party_id}`}
                aria-label={`${customer.name}. Outstanding: ${formatIndianRupees(customer.outstanding_amount)}. Rank ${customer.rank}`}
              >
                {row}
              </Link>
            ) : (
              <div className={className}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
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
  const counts = items.map((item) => {
    const count = Number(item.value);
    return Number.isFinite(count) ? count : 0;
  });
  const total = counts.reduce((sum, count) => sum + count, 0);
  const hasUnavailable = items.some((item) => item.value === "—");
  const allClear = items.every((item) => item.value === "0");
  const countNoun = total === 1 ? "item needs" : "items need";
  const countHeadline = `${total} ${countNoun} your attention`;
  const headline =
    total > 0
      ? `${hasUnavailable ? "At least " : ""}${countHeadline}`
      : allClear
        ? "You're all caught up"
        : "Attention data unavailable";

  return (
    <div className="na">
      <div className="na-summary" role="status">
        <span className={`na-summary-badge${allClear ? " is-clear" : ""}`}>
          {total > 0 ? (
            total
          ) : (
            <WidgetGlyph name={allClear ? "check" : "alert"} />
          )}
        </span>
        <span className="na-summary-copy">
          <strong>{headline}</strong>
          <span>
            {total > 0
              ? hasUnavailable
                ? "Some attention data could not be loaded."
                : "Clear these to keep billing on track"
              : allClear
                ? "Nothing is waiting on you right now"
                : "Some attention data could not be loaded."}
          </span>
        </span>
      </div>

      {total > 0 ? (
        <div className="na-meter" aria-hidden="true">
          {items.map((item, index) =>
            counts[index] > 0 ? (
              <span
                key={item.label}
                className={`na-meter-seg na-${item.tone}`}
                style={{ flexGrow: counts[index] }}
              />
            ) : null,
          )}
        </div>
      ) : null}

      <ul className="na-list">
        {items.map((item, index) => {
          const active = counts[index] > 0;
          const inner = (
            <>
              <span className="na-icon" aria-hidden="true">
                <WidgetGlyph name={item.icon} />
              </span>
              <span className="na-copy">
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </span>
              <span className="na-count">{item.value}</span>
              <span className="na-go" aria-hidden="true">
                <ArrowGlyph />
              </span>
            </>
          );
          return (
            <li
              key={item.label}
              className={`na-row na-${item.tone}${active ? " is-active" : ""}`}
              style={{ animationDelay: `${420 + index * 80}ms` }}
            >
              {canViewInvoices ? (
                <Link className="na-row-inner" to={item.to}>
                  {inner}
                </Link>
              ) : (
                <div className="na-row-inner">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const CASH_FLOW_GHOST_BARS: Array<[number, number]> = [
  [42, 26],
  [60, 38],
  [36, 52],
  [72, 44],
  [54, 32],
  [84, 58],
  [66, 40],
];

function CashFlowPlaceholder({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="cf-ghost" role="status">
      <div className="cf-top">
        <span className="cf-badge">
          <i aria-hidden="true" />
          Coming soon
        </span>
        <span className="cf-legend" aria-hidden="true">
          <span className="is-in">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M7 7l10 10M17 9v8H9" />
            </svg>
            Money in
          </span>
          <span className="is-out">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M7 17L17 7M9 7h8v8" />
            </svg>
            Money out
          </span>
        </span>
      </div>

      <div className="cf-chart" aria-hidden="true">
        {CASH_FLOW_GHOST_BARS.map(([moneyIn, moneyOut], index) => (
          <span
            className="cf-group"
            key={index}
            style={{ "--i": index } as CSSProperties}
          >
            <i className="cf-bar is-in" style={{ height: `${moneyIn}%` }} />
            <i className="cf-bar is-out" style={{ height: `${moneyOut}%` }} />
          </span>
        ))}
      </div>

      <div className="cf-copy">
        <span className="cf-icon" aria-hidden="true">
          <WidgetGlyph name="cash" />
        </span>
        <span>
          <strong>{title}</strong>
          <span>{children}</span>
        </span>
      </div>
    </div>
  );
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
        <CashFlowPlaceholder title="Cash flow is on the way">
          The cash flow feed is not supported yet.
        </CashFlowPlaceholder>
      );
    }
    return <UnavailableWidget metric={metric} />;
  }
  const netAmount = metric.value.amount;
  const numericAmount = Number(netAmount);
  const direction =
    numericAmount > 0
      ? "Cash increased"
      : numericAmount < 0
        ? "Cash decreased"
        : "No net change";

  return (
    <div className="dashboard-cash-flow">
      <p className="dashboard-cash-flow-period">
        {currency} · {fromDate} to {toDate}
      </p>
      <div
        className="dashboard-cash-flow-net"
        role="status"
        aria-label={`Net cash movement: ${formatIndianRupees(netAmount)}`}
      >
        <div className="dashboard-cash-flow-net-result">
          <span>{direction}</span>
          <strong>{formatIndianRupees(netAmount)}</strong>
        </div>
        {metric.value.basis ? <small>{metric.value.basis}</small> : null}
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

function activityLabel(event: DashboardRecentActivityEvent): string {
  const title = safeActivityText(event.title);
  if (title) return title;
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

/** "5 min" / "2 hr" / "3 d" — falls back to a date once it is over a month old. */
function relativeActivityTime(timestamp: string, now: Date): string | null {
  const time = Date.parse(timestamp);
  if (Number.isNaN(time)) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - time) / 60_000));
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d`;
  return formatInvoiceDate(timestamp);
}

function ActivityView({
  events,
  loading,
  error,
}: {
  events: DashboardRecentActivityEvent[];
  loading: boolean;
  error?: string;
}) {
  const now = useClock();
  if (loading) {
    return (
      <div className="widget-skeleton" aria-label="Loading recent activity">
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
      </div>
    );
  }
  if (error) {
    return (
      <WidgetEmpty
        icon="activity"
        title="Activity unavailable"
        compact
        tone="sales"
      >
        {error}
      </WidgetEmpty>
    );
  }
  if (events.length === 0) {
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
    <ol className="dx-activity" aria-label="Recent activity events">
      {events.slice(0, 6).map((event, index) => {
        const actor = safeActivityText(event.actor);
        const description = safeActivityText(event.description);
        const subject =
          safeActivityText(event.related_entity) ??
          safeActivityText(event.subject) ??
          safeActivityText(event.entity) ??
          safeActivityText(event.source_type);
        const reference =
          safeActivityText(event.reference) ??
          safeActivityText(event.source_id);
        const timestamp =
          safeActivityText(event.timestamp) ??
          safeActivityText(event.event_at) ??
          safeActivityText(event.occurred_at);
        const relative = timestamp
          ? relativeActivityTime(timestamp, now)
          : null;
        const detail =
          description && actor
            ? `${description} · By ${actor}`
            : (description ??
              (reference && subject
                ? `${reference} · ${subject}`
                : (reference ??
                  subject ??
                  (actor ? `By ${actor}` : undefined))));
        const eventKey =
          event.id === undefined
            ? `${timestamp ?? "activity"}-${index}`
            : String(event.id);
        return (
          <li key={eventKey} className="dx-activity-item">
            <span className="dx-activity-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                focusable="false"
              >
                <path d="M7 3.75h7l4 4v12.5H7z" />
                <path d="M14 3.75v4h4M10 12h5m-5 3h5" />
              </svg>
            </span>
            <div
              className="dx-activity-copy"
              title={actor ? `By ${actor}` : undefined}
            >
              <strong>{activityLabel(event)}</strong>
              {detail ? <span>{detail}</span> : null}
            </div>
            {relative && timestamp ? (
              <time
                className="dx-activity-time"
                dateTime={timestamp}
                title={formatFinanceDateTime(timestamp) ?? undefined}
              >
                {relative}
              </time>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

const invoiceStatusLabels: Record<RecentInvoiceStatus, string> = {
  paid: "Paid",
  partial: "Partial",
  unpaid: "Unpaid",
  overdue: "Overdue",
  draft: "Draft",
  cancelled: "Cancelled",
};

function formatInvoiceDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: value.length === 10 ? "UTC" : undefined,
  }).format(date);
}

function formatPaymentMode(value?: string): string {
  if (!value) return "—";
  const spaced = value.replace(/[_-]+/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function RecentInvoicesWidget({
  companyId,
  asOfDate,
  canViewInvoices,
}: {
  companyId: string;
  asOfDate: string;
  canViewInvoices: boolean;
}) {
  const { rows, loading, error } = useRecentInvoices(
    companyId,
    asOfDate,
    canViewInvoices,
  );

  return (
    <section
      className="dx-card dx-invoices"
      aria-labelledby="dashboard-recent-invoices-title"
    >
      <header className="dx-invoices-head">
        <h2 id="dashboard-recent-invoices-title">Recent Invoices</h2>
        {canViewInvoices ? (
          <Link className="dx-invoices-all" to="/invoices">
            View all Invoices
          </Link>
        ) : null}
      </header>
      {!canViewInvoices ? (
        <p className="widget-empty dx-invoices-note" role="status">
          You do not have permission to view invoices.
        </p>
      ) : loading ? (
        <div className="widget-skeleton dx-invoices-note" aria-hidden="true">
          <span className="loading-skeleton" />
          <span className="loading-skeleton" />
          <span className="loading-skeleton" />
        </div>
      ) : error ? (
        <p className="widget-empty dx-invoices-note" role="alert">
          Recent invoices could not be loaded.
        </p>
      ) : rows.length === 0 ? (
        <p className="widget-empty dx-invoices-note" role="status">
          No invoices yet.
        </p>
      ) : (
        <div
          className="dx-invoices-wrap"
          role="region"
          aria-label="Recent invoices table"
          tabIndex={0}
        >
          <table className="dx-invoices-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Customer</th>
                <th scope="col">Created On</th>
                <th scope="col">Amount</th>
                <th scope="col">Paid</th>
                <th scope="col">Payment Mode</th>
                <th scope="col">Status</th>
                <th scope="col">Due Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id}>
                  <td>
                    <Link className="dx-invoice-id" to={`/invoices/${row.id}`}>
                      {row.number}
                    </Link>
                  </td>
                  <td>
                    <span className="dx-invoice-customer">
                      <span
                        className={`dx-invoice-avatar dx-invoice-avatar--${index % 6}`}
                        aria-hidden="true"
                      >
                        {initialsOf(row.customer)}
                      </span>
                      <span title={row.customer}>{row.customer}</span>
                    </span>
                  </td>
                  <td>{formatInvoiceDate(row.createdOn)}</td>
                  <td className="tabular-nums">
                    {formatIndianRupees(row.amount)}
                  </td>
                  <td className="tabular-nums">
                    {formatIndianRupees(row.paid)}
                  </td>
                  <td>{formatPaymentMode(row.paymentMode)}</td>
                  <td>
                    <span className={`dx-status is-${row.status}`}>
                      {invoiceStatusLabels[row.status]}
                    </span>
                  </td>
                  <td>{formatInvoiceDate(row.dueDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FinancialFlowWidget({
  metrics,
}: {
  metrics: DashboardSummaryMetrics;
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

function FinancialYearPicker({
  years,
  loading,
  error,
  selectedId,
  fallbackId,
  fallbackName,
  onChange,
  onRetry,
}: {
  years: FinancialYear[];
  loading: boolean;
  error?: string;
  selectedId: string;
  fallbackId: string | null;
  fallbackName?: string;
  onChange: (id: string) => void;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const options = useMemo(() => {
    const result = years.map(({ id, name }) => ({ id, name }));
    if (fallbackId && !result.some((option) => option.id === fallbackId)) {
      result.unshift({
        id: fallbackId,
        name: fallbackName ?? "Current financial year",
      });
    }
    return result;
  }, [fallbackId, fallbackName, years]);
  const selectedIndex = options.findIndex((option) => option.id === selectedId);
  const selectedOption = options[selectedIndex];
  const disabled = loading || Boolean(error) || options.length === 0;

  useEffect(() => {
    if (open) listboxRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  const openOptions = () => {
    if (disabled) return;
    setActiveIndex(selectedIndex < 0 ? 0 : selectedIndex);
    setOpen(true);
  };
  const selectOption = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="ov-year-control" ref={rootRef}>
      <button
        ref={triggerRef}
        className="ov-year-picker"
        type="button"
        aria-label="Financial year"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? "ov-financial-year-listbox" : undefined}
        aria-describedby={error ? "ov-financial-year-error" : undefined}
        aria-busy={loading}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openOptions())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openOptions();
          }
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M7 2.5v3m10-3v3M3.5 9h17M5.5 4.5h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2z" />
        </svg>
        <span className="ov-year-name">
          {selectedOption?.name ??
            (loading
              ? "Loading financial years"
              : error
                ? "Financial years unavailable"
                : "Select financial year")}
        </span>
        <svg
          className={`ov-year-chevron${open ? " is-open" : ""}`}
          viewBox="0 0 20 20"
          aria-hidden="true"
          focusable="false"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      {open ? (
        <div
          ref={listboxRef}
          className="ov-year-menu"
          id="ov-financial-year-listbox"
          role="listbox"
          aria-label="Financial year options"
          aria-activedescendant={`ov-financial-year-option-${activeIndex}`}
          tabIndex={0}
          onBlur={(event) => {
            if (
              !rootRef.current?.contains(event.relatedTarget as Node | null)
            ) {
              setOpen(false);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => (index + 1) % options.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex(
                (index) => (index - 1 + options.length) % options.length,
              );
            } else if (event.key === "Home") {
              event.preventDefault();
              setActiveIndex(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActiveIndex(options.length - 1);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              selectOption(activeIndex);
            } else if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
        >
          {options.map((option, index) => (
            <div
              className={[
                "ov-year-option",
                index === activeIndex ? "is-active" : "",
                option.id === selectedId ? "is-selected" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              id={`ov-financial-year-option-${index}`}
              key={option.id}
              role="option"
              aria-selected={option.id === selectedId}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectOption(index)}
            >
              <span>{option.name}</span>
              {option.id === selectedId ? (
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path d="m4 10 4 4 8-8" />
                </svg>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {error ? (
        <div className="ov-year-error" id="ov-financial-year-error">
          <span role="alert">Could not load financial years: {error}</span>
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
}

function DashboardPageContent({
  data,
  permissions,
  permissionsAvailable,
  userName,
  companyName,
  recentActivity,
  financialYears,
  financialYearsLoading,
  financialYearsError,
  selectedFinancialYearId,
  onFinancialYearChange,
  onRetryFinancialYears,
}: {
  userName?: string;
  companyName?: string;
  data: DashboardSummary;
  permissions: Permission[];
  permissionsAvailable: boolean;
  recentActivity: ReturnType<typeof useRecentActivity>;
  financialYears: FinancialYear[];
  financialYearsLoading: boolean;
  financialYearsError?: string;
  selectedFinancialYearId: string;
  onFinancialYearChange: (financialYearId: string) => void;
  onRetryFinancialYears: () => void;
}) {
  const fxRef = useDashboardFx<HTMLElement>();
  const { metrics } = data;
  const noDueDate = metrics.receivables_no_due_date;
  const revenue = metricAmount(metrics.billed_sales);
  const collections = metricAmount(metrics.collections);
  const totalInvoiced = metricAmount(metrics.total_invoiced);
  const billedNumber = revenue === undefined ? undefined : Number(revenue);
  const collectedNumber =
    collections === undefined ? undefined : Number(collections);
  const collectedPct =
    billedNumber && billedNumber > 0 && collectedNumber !== undefined
      ? Math.min(100, Math.round((collectedNumber / billedNumber) * 100))
      : undefined;
  const trendRows = getTrendRows(metrics) ?? [];
  const trendBars = trendRows.slice(-12);
  const trendMax = Math.max(
    0,
    ...trendBars.map((row) => Number(row.billed_sales)),
  );
  const overviewStats: Array<{
    label: string;
    count?: number;
    sub?: string;
    dot: string;
    to?: string;
    metric: MetricState;
  }> = [
    {
      label: "Open",
      count: metricCount(metrics.receivables, "invoice_count"),
      sub: metrics.receivables.available
        ? `${formatIndianCompact(metrics.receivables.value.amount)} outstanding`
        : unavailableReason(metrics.receivables.reason),
      dot: "green",
      to: "/invoices",
      metric: metrics.receivables,
    },
    {
      label: "Overdue",
      count: metricCount(metrics.overdue_receivables, "invoice_count"),
      sub: metrics.overdue_receivables.available
        ? `${formatIndianCompact(metrics.overdue_receivables.value.amount)} overdue`
        : unavailableReason(metrics.overdue_receivables.reason),
      dot: "red",
      to: "/invoices",
      metric: metrics.overdue_receivables,
    },
    {
      label: "Draft",
      count: metricCount(metrics.draft_invoices, "invoice_count"),
      sub: metrics.draft_invoices.available
        ? `${formatIndianCompact(metrics.draft_invoices.value.amount)} in draft`
        : unavailableReason(metrics.draft_invoices.reason),
      dot: "amber",
      to: "/invoices?status=draft",
      metric: metrics.draft_invoices,
    },
    {
      label: "Pending",
      count: metricCount(metrics.pending_approvals),
      sub: metrics.pending_approvals.available
        ? "Waiting for a decision"
        : unavailableReason(metrics.pending_approvals.reason),
      dot: "blue",
      metric: metrics.pending_approvals,
    },
  ];

  return (
    <section className="dashboard-body" ref={fxRef}>
      <WelcomeBanner
        userName={userName}
        companyName={companyName}
        data={data}
      />
      <section className="ov-grid" aria-label="Revenue and invoice overview">
        <section className="ov-revenue" aria-labelledby="ov-revenue-title">
          <div className="ov-revenue-top">
            <div>
              <h2 id="ov-revenue-title">Total Revenue</h2>
              <strong
                className="ov-revenue-value"
                title={
                  revenue
                    ? `Exact value: ${formatIndianRupees(revenue)}`
                    : undefined
                }
              >
                {revenue === undefined
                  ? "Unavailable"
                  : formatIndianCompact(revenue)}
              </strong>
            </div>
          </div>
          <div className="ov-revenue-mid">
            <div>
              <span className="ov-revenue-label">Collections</span>
              <strong>
                {collections === undefined
                  ? "Unavailable"
                  : formatIndianCompact(collections)}
              </strong>
            </div>
            {collectedPct !== undefined ? (
              <div className="ov-revenue-progress">
                <span>{collectedPct}% Collected</span>
                <span className="ov-dots" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((dot) => (
                    <i
                      key={dot}
                      className={
                        dot < Math.round(collectedPct / 20) ? "on" : ""
                      }
                    />
                  ))}
                </span>
              </div>
            ) : null}
          </div>
          <Link className="ov-revenue-cta" to="/invoices">
            <span>View Details</span>
            <span className="ov-revenue-cta-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </section>

        <section className="ov-invoices" aria-labelledby="ov-invoices-title">
          <div className="ov-invoices-head">
            <h2 id="ov-invoices-title">Invoice Overview</h2>
            <FinancialYearPicker
              years={financialYears}
              loading={financialYearsLoading}
              error={financialYearsError}
              selectedId={selectedFinancialYearId}
              fallbackId={data.meta.financial_year_id}
              fallbackName={data.meta.financial_year?.name}
              onChange={onFinancialYearChange}
              onRetry={onRetryFinancialYears}
            />
          </div>
          <div className="ov-invoices-body">
            <div className="ov-trend">
              <span className="ov-trend-label">Billed sales</span>
              <strong className="ov-trend-value">
                {revenue === undefined
                  ? "Unavailable"
                  : formatIndianCompact(revenue)}
              </strong>
              {trendBars.length > 1 && trendMax > 0 ? (
                <>
                  <div
                    className="ov-bars"
                    role="img"
                    aria-label="Billed sales by period"
                  >
                    {trendBars.map((row, index) => (
                      <span
                        key={`${row.period_start}-${row.period_end}`}
                        className={
                          index === trendBars.length - 1 ? "is-latest" : ""
                        }
                        style={{
                          height: `${Math.max(8, (Number(row.billed_sales) / trendMax) * 100)}%`,
                        }}
                        title={`${trendLabel(row.period_start, row.period_end)}: ${formatIndianRupees(row.billed_sales)}`}
                      />
                    ))}
                  </div>
                  <div className="ov-bars-axis" aria-hidden="true">
                    <span>
                      {trendLabel(
                        trendBars[0].period_start,
                        trendBars[0].period_end,
                      )}
                    </span>
                    <span>
                      {trendLabel(
                        trendBars[trendBars.length - 1].period_start,
                        trendBars[trendBars.length - 1].period_end,
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <p className="ov-trend-empty">No trend data for this period.</p>
              )}
            </div>
            <div className="ov-summary">
              <div className="ov-summary-label">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M7 3.75h7l4 4v12.5H7z" />
                  <path d="M14 3.75v4h4M10 12h5m-5 3h5" />
                </svg>
                Total Invoices Sales
              </div>
              <div className="ov-summary-total">
                <strong
                  title={
                    totalInvoiced
                      ? `Exact value: ${formatIndianRupees(totalInvoiced)}`
                      : undefined
                  }
                >
                  {totalInvoiced === undefined
                    ? "Unavailable"
                    : formatIndianCompact(totalInvoiced)}
                </strong>
              </div>
              <div className="ov-stats">
                {overviewStats.map((stat) => {
                  const body = (
                    <>
                      <span className="ov-stat-label">{stat.label}</span>
                      <span className="ov-stat-count">
                        <i
                          className={`ov-dot is-${stat.dot}`}
                          aria-hidden="true"
                        />
                        {stat.count === undefined ? "—" : stat.count}
                      </span>
                      <span className="ov-stat-sub">{stat.sub}</span>
                    </>
                  );
                  return stat.to ? (
                    <Link key={stat.label} className="ov-stat" to={stat.to}>
                      {body}
                    </Link>
                  ) : (
                    <div key={stat.label} className="ov-stat">
                      {body}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </section>
      <section
        className="dx-trio"
        aria-label="Customers, activity and shortcuts"
      >
        <DxCard
          title="Top Customers"
          to={
            permissionsAvailable && can("party.view", permissions)
              ? "/masters/customers"
              : undefined
          }
        >
          <DashboardTopCustomers
            metric={metrics.top_customers}
            canViewCustomers={
              permissionsAvailable && can("party.view", permissions)
            }
          />
        </DxCard>
        {/* Set ACTIVITY_ROUTE to your audit / activity page to show the header arrow. */}
        <DxCard title="Recent Activity" to={ACTIVITY_ROUTE}>
          <ActivityView
            events={recentActivity.data}
            loading={recentActivity.loading}
            error={recentActivity.error}
          />
        </DxCard>
        <QuickActions
          permissions={permissions}
          permissionsAvailable={permissionsAvailable}
        />
      </section>
      <RecentInvoicesWidget
        companyId={data.meta.company_id}
        asOfDate={data.meta.as_of_date}
        canViewInvoices={permissionsAvailable && can("sales.view", permissions)}
      />
      <div className="dashboard-layout">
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
          subtitle="Net cash movement"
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
        <div className="dashboard-body executive-financial-flow">
          <FinancialFlowWidget metrics={metrics} />
        </div>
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
          <h2>Financial Flow</h2>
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
  const [submittedFilters, setSubmittedFilters] =
    useState<DashboardSummaryFilters | null>(null);
  const [dashboardFinancialYear, setDashboardFinancialYear] = useState<{
    companyId: string;
    id: string;
  } | null>(null);
  const [financialYearsReload, setFinancialYearsReload] = useState(0);
  const [financialYearsResult, setFinancialYearsResult] = useState<{
    companyId: string;
    years?: FinancialYear[];
    error?: string;
  } | null>(null);
  const filters = useMemo(
    () =>
      view === "dashboard"
        ? dashboardFinancialYear?.companyId === companyId
          ? { financial_year_id: dashboardFinancialYear.id }
          : {}
        : (submittedFilters ?? {}),
    [companyId, dashboardFinancialYear, submittedFilters, view],
  );
  const hasPermission = can("accounting.report.view", permissions);
  const enabled = permissionsAvailable && hasPermission && Boolean(companyId);
  const summary = useDashboardSummary(companyId, filters, enabled);
  const recentActivity = useRecentActivity(companyId, enabled);

  useEffect(() => {
    if (view !== "dashboard" || !enabled) return undefined;
    const controller = new AbortController();
    void getFinancialYearsDataSource()
      .then((source) => source.list(companyId, controller.signal))
      .then((years) => {
        if (!controller.signal.aborted) {
          setFinancialYearsResult({ companyId, years });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setFinancialYearsResult({
            companyId,
            error:
              error instanceof Error
                ? error.message
                : "The financial years could not be loaded.",
          });
        }
      });
    return () => controller.abort();
  }, [companyId, enabled, financialYearsReload, view]);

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
        <div className="dx-trio" aria-hidden="true">
          {["Top Customers", "Recent Activity", "Quick Actions"].map(
            (title) => (
              <DxCard key={title} title={title}>
                <div className="widget-skeleton">
                  <span className="loading-skeleton" />
                  <span className="loading-skeleton" />
                  <span className="loading-skeleton" />
                </div>
              </DxCard>
            ),
          )}
        </div>
        <div className="dashboard-layout">
          {(
            [
              ["Receivables ageing", "half"],
              ["Payables ageing", "half"],
              ["Needs attention", "half"],
              ["Cash flow", "half"],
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
            ? "Insights unavailable"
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
    const currentFinancialYears =
      financialYearsResult?.companyId === companyId
        ? (financialYearsResult.years ?? [])
        : [];
    const financialYearsLoading =
      enabled && financialYearsResult?.companyId !== companyId;
    const financialYearsError =
      financialYearsResult?.companyId === companyId
        ? financialYearsResult.error
        : undefined;
    const selectedFinancialYearId =
      (dashboardFinancialYear?.companyId === companyId
        ? dashboardFinancialYear.id
        : undefined) ??
      data.meta.financial_year_id ??
      currentFinancialYears.find((year) => year.is_current)?.id ??
      currentFinancialYears[0]?.id ??
      "";
    return (
      <DashboardPageContent
        userName={userName}
        companyName={companyName}
        data={data}
        permissions={permissions}
        permissionsAvailable={permissionsAvailable}
        recentActivity={recentActivity}
        financialYears={currentFinancialYears}
        financialYearsLoading={financialYearsLoading}
        financialYearsError={financialYearsError}
        selectedFinancialYearId={selectedFinancialYearId}
        onFinancialYearChange={(id) =>
          setDashboardFinancialYear({ companyId, id })
        }
        onRetryFinancialYears={() => {
          setFinancialYearsResult(null);
          setFinancialYearsReload((attempt) => attempt + 1);
        }}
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
