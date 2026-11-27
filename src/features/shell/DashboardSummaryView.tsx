import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import {
  addMoney,
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import type {
  DashboardSummary,
  DashboardSummaryFilters,
  DashboardSummaryMetrics,
} from "./dashboardSummaryDataSource";
import { useDashboardSummary } from "./useDashboardSummary";
import "../prototypes/executive.css";

type Props = {
  companyId: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
  view: "dashboard" | "executive";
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
}: {
  label: string;
  metric: MetricState;
  value?: string | number;
  count?: boolean;
  detail?: string;
  to?: string;
  variant?: "dashboard" | "executive";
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
  const className = variant === "executive" ? "executive-kpi" : "stat-card";
  const children = (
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

  if (to)
    return (
      <Link className={className} to={to}>
        {children}
      </Link>
    );
  return <article className={className}>{children}</article>;
}

function DashboardWidget({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = `dashboard-widget-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className="dashboard-widget" aria-labelledby={id}>
      <div className="widget-heading">
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </section>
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

function AgingTable({
  rows,
  metric,
  title,
}: {
  rows?: AgingRow[];
  metric: MetricState;
  title: string;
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
      <p className="widget-empty" role="status">
        No outstanding invoices in this aging view.
      </p>
    );
  }

  return (
    <>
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
              className={`ageing-segment ageing-${Math.min(index, 3)}`}
              style={{ width: `${width}%` }}
              title={`${label}: ${formatIndianRupees(amount)}`}
            />
          );
        })}
      </div>
      <div className="chart-legend" aria-label={`${title} legend`}>
        {agingBuckets.map(({ key, label }, index) => (
          <span className="legend-item" key={key}>
            <span
              className={`legend-dot ageing-${Math.min(index, 3)}`}
              aria-hidden="true"
            />
            {label}
          </span>
        ))}
      </div>
      <div
        className="data-table-wrap"
        role="region"
        aria-label={`${title} table`}
        tabIndex={0}
      >
        <table className="dashboard-table">
          <caption className="sr-only">{title} by due period</caption>
          <thead>
            <tr>
              <th scope="col">Age</th>
              <th scope="col">Invoices</th>
              <th scope="col" className="amount">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {agingBuckets.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{countByBucket.get(key) ?? 0}</td>
                <td className="amount">
                  {formatIndianRupees(amountByBucket.get(key) ?? "0")}
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row">Total</th>
              <td>{rows.reduce((sum, row) => sum + row.invoice_count, 0)}</td>
              <td className="amount">{formatIndianRupees(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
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
    },
    {
      label: "Total invoiced",
      metric: metrics.total_invoiced,
      amount: metricAmount(metrics.total_invoiced),
    },
    {
      label: "Customer advances",
      metric: metrics.customer_advances,
      amount: metricAmount(metrics.customer_advances),
    },
    {
      label: "Customer credits",
      metric: metrics.customer_credits,
      amount: metricAmount(metrics.customer_credits),
    },
    {
      label: "Receivables without due date",
      metric: metrics.receivables_no_due_date,
      amount: metricAmount(metrics.receivables_no_due_date),
      note: metrics.receivables_no_due_date.available
        ? `${metrics.receivables_no_due_date.value.invoice_count} invoices · document date used for aging`
        : undefined,
    },
    {
      label: "Draft invoices",
      metric: metrics.draft_invoices,
      amount: metricCount(metrics.draft_invoices, "invoice_count"),
      count: true,
      note: metrics.draft_invoices.available
        ? `${formatIndianRupees(metrics.draft_invoices.value.amount)} in draft value`
        : undefined,
    },
    {
      label: "Pending approvals",
      metric: metrics.pending_approvals,
      amount: metricCount(metrics.pending_approvals),
      count: true,
    },
    {
      label: "Estimated GST liability",
      metric: metrics.estimated_gst_liability,
      amount: metricAmount(metrics.estimated_gst_liability),
      note: metrics.estimated_gst_liability.available
        ? "Estimate only; not a filing amount."
        : undefined,
    },
  ];

  return (
    <div className="data-table-wrap">
      <table className="dashboard-table">
        <caption className="sr-only">Additional finance metrics</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col" className="amount">
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.label}>
              <th scope="row">
                {item.label}
                {item.note ? (
                  <small className="dashboard-metric-note">{item.note}</small>
                ) : null}
                {!item.metric.available ? (
                  <small className="dashboard-metric-note">
                    {unavailableReason(item.metric.reason)}
                  </small>
                ) : null}
              </th>
              <td className="amount">
                {item.amount === undefined
                  ? "Unavailable"
                  : item.count
                    ? item.amount
                    : formatIndianRupees(item.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DashboardPageContent({ data }: { data: DashboardSummary }) {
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
      detail: metrics.receivables.available
        ? `${metrics.receivables.value.invoice_count} invoices`
        : undefined,
      to: "/invoices",
    },
    {
      label: "Payables",
      metric: metrics.payables,
      value: metricAmount(metrics.payables),
      detail: metrics.payables.available
        ? `${metrics.payables.value.invoice_count} invoices`
        : undefined,
      to: "/invoices",
    },
    {
      label: "Overdue receivables",
      metric: metrics.overdue_receivables,
      value: metricAmount(metrics.overdue_receivables),
      detail: metrics.overdue_receivables.available
        ? `${metrics.overdue_receivables.value.invoice_count} invoices`
        : undefined,
      to: "/invoices",
    },
    {
      label: "Cash position",
      metric: metrics.cash_position,
      value: metricAmount(metrics.cash_position),
    },
  ];
  const noDueDate = metrics.receivables_no_due_date;

  return (
    <section className="dashboard-body">
      <section
        className="workspace-grid"
        aria-label="Finance key performance indicators"
      >
        {cards.map((card) => (
          <MetricCard key={card.label} {...card} />
        ))}
      </section>
      <div className="dashboard-layout">
        <DashboardWidget title="Receivables ageing">
          <AgingTable
            title="Receivables ageing"
            rows={getAgingRows(metrics.receivables_aging)}
            metric={metrics.receivables_aging}
          />
          {noDueDate.available ? (
            <p className="dashboard-summary-note">
              {formatIndianRupees(noDueDate.value.amount)} across{" "}
              {noDueDate.value.invoice_count} invoices have no due date;
              document date is used for aging.
            </p>
          ) : null}
        </DashboardWidget>
        <DashboardWidget title="Cash flow">
          <UnavailableWidget metric={metrics.cash_flow} />
        </DashboardWidget>
        <DashboardWidget title="Needs attention">
          <UnavailableWidget metric={metrics.attention_items} />
        </DashboardWidget>
        <DashboardWidget title="Recent activity">
          <UnavailableWidget metric={metrics.recent_activity} />
        </DashboardWidget>
        <DashboardWidget title="Payables ageing">
          <AgingTable
            title="Payables ageing"
            rows={getAgingRows(metrics.payables_aging)}
            metric={metrics.payables_aging}
          />
        </DashboardWidget>
        <DashboardWidget title="Additional finance metrics">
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
}: Props) {
  const [period, setPeriod] = useState<ExecutivePeriod>("month");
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
        <LoadingCards count={6} />
        <div className="dashboard-layout">
          {[
            "Receivables ageing",
            "Cash flow",
            "Needs attention",
            "Recent activity",
            "Payables ageing",
            "Additional finance metrics",
          ].map((title) => (
            <DashboardWidget key={title} title={title}>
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
  if (view === "dashboard") return <DashboardPageContent data={data} />;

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
