import { useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import { DashboardPreviewContext } from "../shell/DashboardPreviewContext";
import {
  executivePeriods,
  getExecutivePeriodData,
  type ExecutiveDelta,
  type ExecutivePeriod,
} from "./executiveModel";
import "./executive.css";

type ExecutiveWidgetState = "ready" | "loading" | "empty" | "error";
type ExecutiveMetric =
  | "billedSales"
  | "collections"
  | "receivables"
  | "payables"
  | "overdue"
  | "gstLiability";

const metricCards: Array<{
  key: ExecutiveMetric;
  label: string;
  destination: string;
}> = [
  {
    key: "billedSales",
    label: "Billed sales",
    destination: "/prototypes/invoices",
  },
  {
    key: "collections",
    label: "Collections",
    destination: "/prototypes/receipts",
  },
  {
    key: "receivables",
    label: "Receivables",
    destination: "/prototypes/invoices",
  },
  {
    key: "payables",
    label: "Payables",
    destination: "/prototypes/receipts",
  },
  {
    key: "overdue",
    label: "Overdue",
    destination: "/prototypes/invoices",
  },
  {
    key: "gstLiability",
    label: "GST liability (estimate)",
    destination: "/prototypes/executive#gst-compliance",
  },
];

function shortRupees(value: string): string {
  return formatIndianCompact(value)
    .replace("₹ ", "Rs ")
    .replace(/(L|Cr)$/, " $1");
}

function Delta({ value }: { value: ExecutiveDelta }) {
  const icon =
    value.direction === "up" ? "↑" : value.direction === "down" ? "↓" : "→";
  return (
    <span className={`executive-delta executive-delta--${value.direction}`}>
      <span aria-hidden="true">{icon}</span>
      <span>
        {value.direction} {value.value} vs last period
      </span>
    </span>
  );
}

function WidgetState({
  state,
  onRetry,
  children,
}: {
  state: ExecutiveWidgetState;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (state === "loading") {
    return (
      <div className="executive-skeleton" role="status" aria-busy="true">
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
      </div>
    );
  }
  if (state === "empty") {
    return (
      <p className="executive-empty" role="status">
        No sample data for this period.
      </p>
    );
  }
  if (state === "error") {
    return (
      <div className="executive-error">
        <p role="alert">This sample widget could not be loaded.</p>
        <button type="button" className="secondary-button" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  return children;
}

function ExecutiveChart({
  period,
  rows,
  billedSales,
  collections,
}: {
  period: ExecutivePeriod;
  rows: ReturnType<typeof getExecutivePeriodData>["trend"];
  billedSales: string;
  collections: string;
}) {
  const step = rows.length > 1 ? 520 / (rows.length - 1) : 0;
  const bars = rows.map((row, index) => ({
    ...row,
    x: 78 + index * step,
  }));
  const billedPattern = `billed-${period}`;
  const collectionPattern = `collections-${period}`;

  return (
    <>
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
      <svg
        className="executive-chart"
        viewBox="0 0 640 250"
        role="img"
        aria-labelledby="executive-trend-title executive-trend-description"
      >
        <title id="executive-trend-title">
          Revenue versus collections trend
        </title>
        <desc id="executive-trend-description">
          Paired bars compare billed sales and collections for the selected
          period. Exact amounts are available in the table below.
        </desc>
        <defs>
          <pattern
            id={billedPattern}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
          >
            <rect width="6" height="6" fill="var(--color-accent-tint)" />
            <path
              d="M0 6L6 0"
              stroke="var(--color-accent-strong)"
              strokeWidth="1.5"
            />
          </pattern>
          <pattern
            id={collectionPattern}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
          >
            <rect width="6" height="6" fill="var(--color-info-tint)" />
            <circle cx="3" cy="3" r="1" fill="var(--color-info)" />
          </pattern>
        </defs>
        <text className="executive-axis-title" x="78" y="18">
          Amount (Rs, visual scale)
        </text>
        {[58, 112, 166].map((y) => (
          <line
            key={y}
            className="executive-gridline"
            x1="70"
            x2="620"
            y1={y}
            y2={y}
          />
        ))}
        <line className="executive-axis" x1="70" x2="620" y1="220" y2="220" />
        {bars.map((row) => (
          <g key={row.label}>
            <rect
              x={row.x - 16}
              y={220 - row.billedHeight * 2.4}
              width="14"
              height={row.billedHeight * 2.4}
              fill={`url(#${billedPattern})`}
              rx="2"
            />
            <rect
              x={row.x + 2}
              y={220 - row.collectionsHeight * 2.4}
              width="14"
              height={row.collectionsHeight * 2.4}
              fill={`url(#${collectionPattern})`}
              rx="2"
            />
            <text
              className="executive-axis-label"
              x={row.x}
              y="238"
              textAnchor="middle"
            >
              {row.label}
            </text>
          </g>
        ))}
        <text
          className="executive-axis-title"
          x="345"
          y="248"
          textAnchor="middle"
        >
          Period
        </text>
      </svg>
      <details className="executive-table-details">
        <summary>View as table</summary>
        <div
          className="data-table-wrap"
          role="region"
          aria-label="Revenue and collections table"
          tabIndex={0}
        >
          <table className="dashboard-table executive-table">
            <caption className="sr-only">
              Exact billed sales and collections for the selected period
            </caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="amount">
                  Billed sales (Rs)
                </th>
                <th scope="col" className="amount">
                  Collections (Rs)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="amount">
                    {formatIndianRupees(row.billedSales)}
                  </td>
                  <td className="amount">
                    {formatIndianRupees(row.collections)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="amount">{formatIndianRupees(billedSales)}</td>
                <td className="amount">{formatIndianRupees(collections)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>
    </>
  );
}

export function ExecutiveDashboardPage() {
  const preview = useContext(DashboardPreviewContext);
  const state: ExecutiveWidgetState = preview?.state ?? "ready";
  const [period, setPeriod] = useState<ExecutivePeriod>("month");
  const data = getExecutivePeriodData(period);
  const retry = () => preview?.setState("ready");
  const metrics = {
    billedSales: data.billedSales,
    collections: data.collections,
    receivables: data.receivables,
    payables: data.payables,
    overdue: data.overdue,
    gstLiability: data.gstLiability,
  };

  return (
    <section className="executive-page">
      <p className="executive-scope-note">Showing the selected company only.</p>

      <fieldset className="executive-period-selector">
        <legend>Reporting period</legend>
        <div role="group" aria-label="Reporting period">
          {executivePeriods.map((option) => (
            <button
              type="button"
              key={option.value}
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <section className="executive-widget" aria-labelledby="executive-kpis">
        <h2 id="executive-kpis" className="sr-only">
          Executive key performance indicators
        </h2>
        <WidgetState state={state} onRetry={retry}>
          <div className="executive-kpi-grid">
            {metricCards.map((card) => {
              const exact = formatIndianRupees(metrics[card.key]);
              const delta = data.deltas[card.key];
              return (
                <Link
                  className="executive-kpi"
                  key={card.key}
                  to={card.destination}
                  aria-label={`${card.label} ${shortRupees(metrics[card.key])} ${delta.direction} ${delta.value} vs last period View. Exact amount ${exact}`}
                >
                  <span className="executive-kpi-label">{card.label}</span>{" "}
                  <strong title={`Exact amount: ${exact}`}>
                    {shortRupees(metrics[card.key])}
                  </strong>{" "}
                  <Delta value={delta} />{" "}
                  <span className="executive-kpi-view">View</span>
                </Link>
              );
            })}
          </div>
        </WidgetState>
      </section>

      <div className="executive-widget-grid">
        <section
          className="executive-widget executive-trend-widget"
          aria-labelledby="executive-trend-heading"
        >
          <h2 id="executive-trend-heading">Revenue vs collections trend</h2>
          <WidgetState state={state} onRetry={retry}>
            <ExecutiveChart
              period={period}
              rows={data.trend}
              billedSales={data.billedSales}
              collections={data.collections}
            />
          </WidgetState>
        </section>

        <section
          className="executive-widget executive-customers-widget"
          aria-labelledby="executive-customers-heading"
        >
          <h2 id="executive-customers-heading">
            Top 5 customers by outstanding
          </h2>
          <WidgetState state={state} onRetry={retry}>
            <ol className="executive-customer-list">
              {data.customers.map((customer) => (
                <li key={customer.name}>
                  <div className="executive-customer-heading">
                    <span>{customer.name}</span>
                    <strong className="tabular-nums">
                      {formatIndianRupees(customer.outstanding)}
                    </strong>
                  </div>
                  <div
                    className="executive-customer-track"
                    role="img"
                    aria-label={`${customer.name}: ${formatIndianRupees(customer.outstanding)}`}
                  >
                    <span style={{ width: `${customer.barWidth}%` }} />
                  </div>
                </li>
              ))}
            </ol>
            <p className="executive-widget-total">
              Total receivables:{" "}
              <strong>{formatIndianRupees(data.receivables)}</strong>
            </p>
          </WidgetState>
        </section>

        <section
          className="executive-widget executive-compliance-widget"
          id="gst-compliance"
          aria-labelledby="executive-compliance-heading"
        >
          <h2 id="executive-compliance-heading">GST compliance checklist</h2>
          <WidgetState state={state} onRetry={retry}>
            <div className="executive-checklist">
              {data.checklist.map((item) => (
                <article className="executive-checklist-row" key={item.name}>
                  <div>
                    <h3>{item.name}</h3>
                    <p>Due date: [TBC: CA to confirm]</p>
                    <p>Owner: [TBC: owner]</p>
                  </div>
                  <span
                    className={`executive-status executive-status--${item.status
                      .toLowerCase()
                      .replaceAll(" ", "-")
                      .replace(/[()]/g, "")}`}
                  >
                    <span aria-hidden="true">
                      {item.status === "Filed (sample)"
                        ? "✓"
                        : item.status === "Ready for review"
                          ? "○"
                          : item.status === "In progress"
                            ? "◷"
                            : "–"}
                    </span>
                    {item.status}
                  </span>
                </article>
              ))}
            </div>
            <p className="executive-compliance-note">
              GSTR-3B values are estimates. Compliance data is prepared, not
              submitted.
            </p>
          </WidgetState>
        </section>
      </div>
    </section>
  );
}
