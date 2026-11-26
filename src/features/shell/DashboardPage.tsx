import { useContext, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import {
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import {
  DashboardPreviewContext,
  type DashboardState,
} from "./DashboardPreviewContext";

export function DashboardStateControl({
  state,
  onChange,
  label = "Preview dashboard state",
}: {
  state: DashboardState;
  onChange: (state: DashboardState) => void;
  label?: string;
}) {
  return (
    <div className="state-preview" role="group" aria-label={label}>
      <span>State:</span>
      {(
        [
          ["ready", "Normal"],
          ["loading", "Loading"],
          ["empty", "Empty"],
          ["error", "Error"],
        ] as const
      ).map(([value, label]) => (
        <button
          type="button"
          key={value}
          aria-pressed={state === value}
          onClick={() => onChange(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type Kpi = {
  label: string;
  value: string;
  currency?: boolean;
  delta: string;
  direction: "up" | "down" | "steady";
  to: string;
  points: string;
};

const kpiData: Kpi[] = [
  {
    label: "Receivables",
    value: "1820450.75",
    currency: true,
    delta: "up 8.4% vs last month",
    direction: "up",
    to: "/invoices",
    points: "1,16 11,12 21,14 31,8 41,11 51,3",
  },
  // Payables is hidden temporarily.
  // {
  //   label: "Payables",
  //   value: "982340.00",
  //   currency: true,
  //   delta: "down 2.1% vs last month",
  //   direction: "down",
  //   to: "/prototypes/receipts",
  //   points: "1,4 11,9 21,6 31,12 41,10 51,16",
  // },
  {
    label: "Cash position",
    value: "1245320.45",
    currency: true,
    delta: "up 3.2% vs last month",
    direction: "up",
    to: "/prototypes/executive",
    points: "1,15 11,14 21,9 31,11 41,5 51,3",
  },
  {
    label: "Collections this month",
    value: "6382100.00",
    currency: true,
    delta: "up 5.6% vs last month",
    direction: "up",
    to: "/prototypes/receipts",
    points: "1,17 11,12 21,13 31,8 41,7 51,2",
  },
  {
    label: "Overdue",
    value: "1001247.91",
    currency: true,
    delta: "down 1.8% vs last month",
    direction: "down",
    to: "/invoices",
    points: "1,3 11,5 21,8 31,6 41,13 51,16",
  },
  {
    label: "GST liability",
    value: "746000.00",
    currency: true,
    delta: "up 1.2% vs last month",
    direction: "up",
    to: "/prototypes/executive",
    points: "1,15 11,13 21,11 31,10 41,6 51,3",
  },
  {
    label: "Draft invoices",
    value: "8",
    delta: "2 created this week",
    direction: "steady",
    to: "/invoices",
    points: "1,8 11,8 21,11 31,8 41,8 51,5",
  },
  // Reconciliation exceptions is hidden temporarily.
  // {
  //   label: "Reconciliation exceptions",
  //   value: "3",
  //   delta: "1 fewer than last month",
  //   direction: "down",
  //   to: "/prototypes/executive",
  //   points: "1,4 11,7 21,7 31,10 41,13 51,16",
  // },
];

const ageingRows = [
  {
    label: "0–30 days",
    invoices: "18",
    amount: "819202.84",
    width: "45%",
  },
  {
    label: "31–60 days",
    invoices: "8",
    amount: "509726.21",
    width: "28%",
  },
  {
    label: "61–90 days",
    invoices: "4",
    amount: "309476.63",
    width: "17%",
  },
  {
    label: "90+ days",
    invoices: "2",
    amount: "182045.07",
    width: "10%",
  },
];

const cashFlowRows = [
  {
    month: "Jun",
    in: "5420000.00",
    out: "4180000.00",
    inHeight: 74,
    outHeight: 58,
  },
  {
    month: "Jul",
    in: "5860000.00",
    out: "4410000.00",
    inHeight: 80,
    outHeight: 61,
  },
  {
    month: "Aug",
    in: "5130000.00",
    out: "4370000.00",
    inHeight: 70,
    outHeight: 60,
  },
  {
    month: "Sep",
    in: "6380000.00",
    out: "4850000.00",
    inHeight: 87,
    outHeight: 66,
  },
  {
    month: "Oct",
    in: "6740000.00",
    out: "5220000.00",
    inHeight: 92,
    outHeight: 71,
  },
  {
    month: "Nov",
    in: "7210000.00",
    out: "5560000.00",
    inHeight: 98,
    outHeight: 76,
  },
];

const attentionItems = [
  {
    count: "6",
    label: "6 invoices overdue; oldest is 12 days overdue",
    to: "/invoices",
  },
  {
    count: "2",
    label: "E-invoice deadlines approaching",
    to: "/invoices",
  },
  {
    count: "3",
    label: "Vendor GSTIN checks need review",
    to: "/prototypes/executive",
  },
  // Reconciliation exceptions is hidden temporarily.
  // {
  //   count: "3",
  //   label: "Reconciliation exceptions to review",
  //   to: "/prototypes/executive",
  // },
];

const activityRows = [
  {
    who: "Demo Finance User",
    what: "Issued sample invoice INV-S-2048",
    at: "2026-11-19T05:35:00Z",
    relative: "Today · 11:05 am",
  },
  {
    who: "Sample Finance Admin",
    what: "Recorded a sample receipt",
    at: "2026-11-19T03:12:00Z",
    relative: "Today · 8:42 am",
  },
  {
    who: "Demo Finance User",
    what: "Reviewed a GSTIN status",
    at: "2026-11-18T12:15:00Z",
    relative: "Yesterday",
  },
  {
    who: "Sample Finance Admin",
    what: "Reconciled a sample statement",
    at: "2026-11-18T09:05:00Z",
    relative: "Yesterday",
  },
];

function Sparkline({ points }: { points: string }) {
  return (
    <svg
      className="stat-sparkline"
      viewBox="0 0 52 20"
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KpiCard({ item }: { item: Kpi }) {
  const exactAmount = item.currency
    ? formatIndianRupees(item.value)
    : item.value;
  const shownValue = item.currency
    ? formatIndianCompact(item.value)
    : item.value;
  const arrow =
    item.direction === "up" ? "↑" : item.direction === "down" ? "↓" : "→";
  return (
    <NavLink className="stat-card" to={item.to}>
      <span className="stat-card-label">{item.label}</span>
      <strong title={`Exact amount: ${exactAmount}`}>{shownValue}</strong>
      <span className="stat-card-meta">
        <span className={`trend ${item.direction}`}>
          <span aria-hidden="true">{arrow}</span> {item.delta}
        </span>
        <Sparkline points={item.points} />
      </span>
      {item.currency && (
        <span className="sr-only">Exact amount: {exactAmount}</span>
      )}
      <span className="kpi-view">View</span>
    </NavLink>
  );
}

function DashboardWidget({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = title.toLowerCase().replaceAll(" ", "-");
  return (
    <section className="dashboard-widget" aria-labelledby={`widget-${id}`}>
      <div className="widget-heading">
        <h2 id={`widget-${id}`}>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function WidgetState({
  state,
  onRetry,
}: {
  state: DashboardState;
  onRetry?: () => void;
}) {
  if (state === "loading") {
    return (
      <div
        className="widget-skeleton"
        role="status"
        aria-label="Loading widget"
        aria-busy="true"
      >
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
      </div>
    );
  }
  if (state === "empty") {
    return (
      <p className="widget-empty" role="status">
        No sample activity for this widget.
      </p>
    );
  }
  return (
    <div className="widget-error">
      <p role="alert">This widget could not be loaded.</p>
      <button type="button" className="secondary-button" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function DashboardUnavailableCards({
  state,
  onRetry,
}: {
  state: DashboardState;
  onRetry: () => void;
}) {
  if (state === "loading") {
    return Array.from({ length: 6 }, (_, index) => (
      <article className="stat-card skeleton-card" key={index} aria-busy="true">
        <span className="loading-skeleton skeleton-label" />
        <span className="loading-skeleton skeleton-value" />
        <span className="loading-skeleton skeleton-meta" />
      </article>
    ));
  }
  return (
    <div className="dashboard-kpi-empty">
      <WidgetState state={state} onRetry={onRetry} />
    </div>
  );
}

function ReceivablesAgeing() {
  return (
    <>
      <div
        className="ageing-bar"
        role="img"
        aria-label="Receivables ageing: 0 to 30 days 45 percent; 31 to 60 days 28 percent; 61 to 90 days 17 percent; 90 days or more 10 percent."
      >
        {ageingRows.map((row, index) => (
          <span
            className={`ageing-segment ageing-${index}`}
            key={row.label}
            style={{ width: row.width }}
          />
        ))}
      </div>
      <div className="chart-legend">
        {ageingRows.map((row, index) => (
          <span className="legend-item" key={row.label}>
            <span className={`legend-dot ageing-${index}`} aria-hidden="true" />
            {row.label}
          </span>
        ))}
      </div>
      <div
        className="data-table-wrap"
        role="region"
        aria-label="Receivables ageing table"
        tabIndex={0}
      >
        <table className="dashboard-table">
          <caption className="sr-only">
            Sample receivables ageing by due period
          </caption>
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
            {ageingRows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.invoices}</td>
                <td className="amount">{formatIndianRupees(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CashFlow() {
  return (
    <>
      <div
        className="chart-legend"
        role="group"
        aria-label="Cash flow chart legend"
      >
        <span className="legend-item">
          <span className="legend-dot cashflow-in" aria-hidden="true" />
          Money in
        </span>
        <span className="legend-item">
          <span className="legend-dot cashflow-out" aria-hidden="true" />
          Money out
        </span>
      </div>
      <svg
        className="cashflow-chart"
        viewBox="0 0 520 180"
        role="img"
        aria-labelledby="cashflow-title cashflow-desc"
      >
        <title id="cashflow-title">Six-month sample cash flow</title>
        <desc id="cashflow-desc">
          Paired monthly bars compare money received and money paid, in lakh
          rupees.
        </desc>
        <text x="52" y="14">
          Amount (₹ lakh)
        </text>
        {[30, 65, 100, 135].map((y) => (
          <g key={y}>
            <line
              x1="52"
              x2="510"
              y1={y}
              y2={y}
              className="cashflow-gridline"
            />
            <text x="6" y={y + 3}>
              ₹{Math.round((135 - y) / 1.4)}L
            </text>
          </g>
        ))}
        {cashFlowRows.map((row, index) => {
          const x = 70 + index * 72;
          return (
            <g key={row.month}>
              <rect
                className="cashflow-in"
                x={x}
                y={135 - row.inHeight}
                width="18"
                height={row.inHeight}
                rx="2"
              />
              <rect
                className="cashflow-out"
                x={x + 22}
                y={135 - row.outHeight}
                width="18"
                height={row.outHeight}
                rx="2"
              />
              <text x={x + 2} y="157">
                {row.month}
              </text>
            </g>
          );
        })}
        <text x="52" y="174">
          Month
        </text>
      </svg>
      <details className="chart-table-details">
        <summary>View cash flow as table</summary>
        <div
          className="data-table-wrap"
          role="region"
          aria-label="Cash flow table"
          tabIndex={0}
        >
          <table className="dashboard-table">
            <caption className="sr-only">
              Sample monthly cash flow in lakh rupees
            </caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col" className="amount">
                  Money in
                </th>
                <th scope="col" className="amount">
                  Money out
                </th>
              </tr>
            </thead>
            <tbody>
              {cashFlowRows.map((row) => (
                <tr key={row.month}>
                  <th scope="row">{row.month}</th>
                  <td className="amount">{formatIndianRupees(row.in)}</td>
                  <td className="amount">{formatIndianRupees(row.out)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function NeedsAttention() {
  return (
    <ol className="attention-list">
      {attentionItems.map((item) => (
        <li key={item.label}>
          <NavLink to={item.to}>
            <span className="attention-count">{item.count}</span>
            <span className="attention-copy">{item.label}</span>
            <span aria-hidden="true">→</span>
          </NavLink>
        </li>
      ))}
    </ol>
  );
}

function RecentActivity() {
  return (
    <div
      className="data-table-wrap"
      role="region"
      aria-label="Recent activity table"
      tabIndex={0}
    >
      <table className="activity-table">
        <caption className="sr-only">Recent sample finance activity</caption>
        <thead>
          <tr>
            <th scope="col">Who</th>
            <th scope="col">What</th>
            <th scope="col">When</th>
          </tr>
        </thead>
        <tbody>
          {activityRows.map((row) => (
            <tr key={`${row.who}-${row.at}`}>
              <td>{row.who}</td>
              <td>{row.what}</td>
              <td>
                <time dateTime={row.at}>{row.relative}</time>
                <small className="activity-absolute-time">
                  {formatFinanceDateTime(row.at)}
                </small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DashboardPage({
  state: forcedState,
}: {
  state?: DashboardState;
}) {
  const preview = useContext(DashboardPreviewContext);
  const state = forcedState ?? preview?.state ?? "ready";
  const resetState = () => preview?.setState("ready");

  if (state === "loading") {
    return (
      <div
        className="dashboard-body"
        role="region"
        aria-label="Dashboard content"
        aria-busy="true"
      >
        <section
          className="workspace-grid"
          aria-label="Loading finance indicators"
          aria-busy="true"
        >
          <DashboardUnavailableCards state={state} onRetry={resetState} />
        </section>
        <div className="dashboard-layout">
          {[
            "Receivables ageing",
            "Cash flow",
            "Needs attention",
            "Recent activity",
          ].map((title) => (
            <DashboardWidget key={title} title={title}>
              <WidgetState state="loading" />
            </DashboardWidget>
          ))}
        </div>
        <p role="status" className="sr-only">
          Loading dashboard sample data.
        </p>
      </div>
    );
  }

  const unavailable = state === "empty" || state === "error";
  return (
    <div className="dashboard-body">
      {unavailable ? (
        <section className="dashboard-state-banner" aria-live="polite">
          {state === "empty" ? (
            <p role="status">
              No finance activity is available for this period.
            </p>
          ) : (
            <p role="alert">Dashboard sample data could not be loaded.</p>
          )}
          {state === "error" ? (
            <button
              type="button"
              className="secondary-button"
              onClick={resetState}
            >
              Retry
            </button>
          ) : null}
        </section>
      ) : null}
      <section
        className="workspace-grid"
        aria-label="Finance key performance indicators"
      >
        {unavailable ? (
          <DashboardUnavailableCards state={state} onRetry={resetState} />
        ) : (
          kpiData.map((item) => <KpiCard key={item.label} item={item} />)
        )}
      </section>
      <div className="dashboard-layout">
        <DashboardWidget title="Receivables ageing">
          {unavailable ? (
            <WidgetState state={state} onRetry={resetState} />
          ) : (
            <ReceivablesAgeing />
          )}
        </DashboardWidget>
        <DashboardWidget title="Cash flow">
          {unavailable ? (
            <WidgetState state={state} onRetry={resetState} />
          ) : (
            <CashFlow />
          )}
        </DashboardWidget>
        <DashboardWidget title="Needs attention">
          {unavailable ? (
            <WidgetState state={state} onRetry={resetState} />
          ) : (
            <NeedsAttention />
          )}
        </DashboardWidget>
        <DashboardWidget title="Recent activity">
          {unavailable ? (
            <WidgetState state={state} onRetry={resetState} />
          ) : (
            <RecentActivity />
          )}
        </DashboardWidget>
      </div>
    </div>
  );
}
