import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import {
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import {
  formatDate,
  formatPercent,
  unavailableReason,
  type InsightsModel,
  type Movement,
  type Polarity,
} from "./insightsModel";
import { INSIGHT_THRESHOLDS } from "./insightRules";
import { AgingColumns, DonutGauge, TaxBar, TrendChart } from "./InsightsCharts";
import {
  DeltaBadge,
  KindTag,
  Panel,
  SectionTitle,
  UnavailableNote,
} from "./InsightsParts";
import { useInsightsReveal } from "./useInsightsMotion";
import type { TdsTcsInsights } from "./insightsTdsTcsDataSource";
import type { TdsTcsInsightsState } from "./useInsightsTdsTcs";
import type {
  OutstandingPayable,
  VendorJournalGroup,
} from "./insightsPayablesDataSource";
import type {
  InsightsOutstandingPayables,
  InsightsVendorJournalHistory,
} from "./useInsightsPayables";

type SectionProps = { model: InsightsModel; permissions: Permission[] };

/* ------------------------------------------------------------------ */
/* Performance                                                         */
/* ------------------------------------------------------------------ */

function LedgerRow({
  label,
  hint,
  movement,
  polarity,
  count = false,
}: {
  label: string;
  hint: string;
  movement: Movement;
  polarity: Polarity;
  count?: boolean;
}) {
  return (
    <li className="ins-ledger-row">
      <div>
        <span className="ins-ledger-label">{label}</span>
        <span className="ins-ledger-hint">{hint}</span>
      </div>
      {movement.state === "ok" ? (
        <div className="ins-ledger-values">
          <strong
            className="ins-num"
            title={
              movement.exact ? formatIndianRupees(movement.exact) : undefined
            }
          >
            {count ? movement.value : formatIndianCompact(movement.value)}
          </strong>
          <DeltaBadge
            result={movement.delta}
            polarity={polarity}
            count={count}
          />
          {movement.delta.status === "ok" ? (
            <span className="ins-ledger-prev">
              was{" "}
              {count
                ? movement.delta.delta.previous
                : formatIndianCompact(movement.delta.delta.previous)}
            </span>
          ) : null}
        </div>
      ) : (
        <UnavailableNote reason={movement.reason} />
      )}
    </li>
  );
}

function TdsTcsSummaryCards({ stats }: { stats: TdsTcsInsights }) {
  const { tds, tcs } = stats.data;
  return (
    <div className="ins-tax-summary-grid">
      <article className="ins-tax-summary-card ins-tax-summary-card--tds">
        <h4>
          <span className="ins-tax-summary-marker" aria-hidden="true" />
          TDS
        </h4>
        <div className="ins-tax-summary-total">
          <span>Total TDS</span>
          <strong
            className="ins-num"
            title={formatIndianRupees(tds.total_amount)}
          >
            {formatIndianCompact(tds.total_amount)}
          </strong>
        </div>
        <dl className="ins-tax-summary-details">
          <div>
            <dt>Upfront</dt>
            <dd>
              <strong>{formatIndianCompact(tds.upfront.amount)}</strong>
              <span>{tds.upfront.invoice_count} invoices</span>
            </dd>
          </div>
          <div>
            <dt>Post-issue adjustments</dt>
            <dd>
              <strong>
                {formatIndianCompact(tds.post_issue_adjustments.amount)}
              </strong>
              <span>
                {tds.post_issue_adjustments.adjustment_count} adjustments ·{" "}
                {tds.post_issue_adjustments.invoice_count} invoices
              </span>
            </dd>
          </div>
        </dl>
      </article>
      <article className="ins-tax-summary-card ins-tax-summary-card--tcs">
        <h4>
          <span className="ins-tax-summary-marker" aria-hidden="true" />
          TCS
        </h4>
        <dl className="ins-tax-summary-details ins-tax-summary-details--tcs">
          <div>
            <dt>Amount</dt>
            <dd>
              <strong
                className="ins-num"
                title={formatIndianRupees(tcs.amount)}
              >
                {formatIndianCompact(tcs.amount)}
              </strong>
            </dd>
          </div>
          <div>
            <dt>Invoices</dt>
            <dd>
              <strong>{tcs.invoice_count}</strong>
            </dd>
          </div>
        </dl>
      </article>
    </div>
  );
}

export function PerformanceSection({
  model,
  permissions,
  tdsTcsStats,
}: SectionProps & { tdsTcsStats?: TdsTcsInsightsState | null }) {
  const { context } = model;
  return (
    <>
      <SectionTitle
        id="ins-performance"
        title="Performance"
        description="How billing and collections moved, and what the tax on those sales is made of."
      />
      <div className="ins-grid">
        <Panel
          id="ins-trend-title"
          title="Billed sales and collections"
          kind="flow"
          span={8}
          lead={`Billed sales are before tax. Collections are receipts posted in each period, not matched to the invoices billed in it.`}
        >
          {model.trend.ok ? (
            <>
              <TrendChart view={model.trend.value} />
              {model.trend.value.collectionsReason ? (
                <UnavailableNote
                  title="Collections series"
                  reason={model.trend.value.collectionsReason}
                />
              ) : null}
            </>
          ) : (
            <UnavailableNote title="Trend" reason={model.trend.reason} />
          )}
        </Panel>

        <Panel
          id="ins-movement-title"
          title="Change on previous period"
          kind="flow"
          span={4}
          lead={
            context.comparisonFrom
              ? `Against ${formatDate(context.comparisonFrom)} to ${formatDate(context.comparisonTo)}.`
              : "Against the immediately preceding period of equal length."
          }
        >
          <ul className="ins-ledger">
            <LedgerRow
              label="Billed sales"
              hint="Before tax"
              movement={model.billedSales}
              polarity="higher-better"
            />
            <LedgerRow
              label="Total invoiced"
              hint="Including tax"
              movement={model.totalInvoiced}
              polarity="higher-better"
            />
            <LedgerRow
              label="Collections"
              hint="Receipts posted"
              movement={model.collections}
              polarity="higher-better"
            />
          </ul>
          {model.collectedVsInvoiced !== undefined ? (
            <div className="ins-derived">
              <div className="ins-derived-head">
                <span>Collected against invoiced</span>
                <KindTag kind="derived" />
              </div>
              <strong className="ins-num">
                {formatPercent(model.collectedVsInvoiced * 100)}
              </strong>
              <p>
                Collections ÷ total invoiced in this period. Receipts are not
                matched to invoices, so this can exceed 100% when older invoices
                are paid.
              </p>
            </div>
          ) : null}
        </Panel>

        <Panel
          id="ins-tax-title"
          title="Tax on sales"
          kind="flow"
          span={12}
          lead="Tax charged on posted sales documents in the period, net of returns. This is invoiced tax, not tax collected in cash."
        >
          {model.tax.ok ? (
            model.tax.value.total > 0 ? (
              <div className="ins-tax">
                <div className="ins-tax-total">
                  <span>Total tax on sales</span>
                  <strong
                    className="ins-num"
                    title={formatIndianRupees(model.tax.value.total)}
                  >
                    {formatIndianCompact(model.tax.value.total)}
                  </strong>
                </div>
                <div className="ins-tax-bar">
                  <TaxBar view={model.tax.value} />
                </div>
              </div>
            ) : (
              <p className="ins-empty" role="status">
                No tax was charged on posted sales in this period.
              </p>
            )
          ) : (
            <UnavailableNote reason={model.tax.reason} />
          )}
        </Panel>
        {can("sales.view", permissions) &&
        can("payment.view", permissions) &&
        tdsTcsStats ? (
          <Panel
            id="ins-tds-tcs-title"
            title="TDS and TCS"
            kind="flow"
            lead="Server-provided figures for this period. Invoice TDS/TCS use invoice dates; post-issue TDS adjustments use adjustment dates."
            span={12}
          >
            {tdsTcsStats.status === "loading" ? (
              <p className="ins-empty" role="status">
                Loading TDS and TCS figures…
              </p>
            ) : tdsTcsStats.status === "error" ? (
              <p className="ins-empty" role="alert">
                {tdsTcsStats.message}
              </p>
            ) : (
              <TdsTcsSummaryCards stats={tdsTcsStats.data} />
            )}
          </Panel>
        ) : null}
      </div>
    </>
  );
}

function agingBucketLabel(bucket: OutstandingPayable["aging_bucket"]): string {
  switch (bucket) {
    case "current":
      return "Current";
    case "1_30":
      return "1–30 days";
    case "31_60":
      return "31–60 days";
    case "61_90":
      return "61–90 days";
    case "over_90":
      return "Over 90 days";
    default:
      return "—";
  }
}

function OutstandingPayablesDetails({
  payableBills,
}: {
  payableBills: InsightsOutstandingPayables;
}) {
  const { state } = payableBills;
  return (
    <div className="ins-payables-detail">
      <h4>Outstanding bills</h4>
      <p className="ins-muted">
        Bill rows and balances are returned by the server. Where a due date is
        missing, the server uses the document date for aging.
      </p>
      {state.status === "loading" ? (
        <p className="ins-empty" role="status">
          Loading outstanding bills…
        </p>
      ) : state.status === "error" ? (
        <div className="ins-payables-error">
          <p role="alert">{state.message}</p>
          <button
            type="button"
            className="ins-button"
            onClick={payableBills.retry}
          >
            Retry
          </button>
        </div>
      ) : state.data.length === 0 ? (
        <p className="ins-empty" role="status">
          No outstanding payable bills were returned for this date.
        </p>
      ) : (
        <>
          <div className="ins-table-scroll">
            <table className="ins-payables-table">
              <caption className="sr-only">
                Outstanding payable bills with server-provided balances and
                aging buckets.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col">Bill number</th>
                  <th scope="col">Document date</th>
                  <th scope="col">Due date</th>
                  <th scope="col" className="ins-num">
                    Balance
                  </th>
                  <th scope="col">Aging bucket</th>
                  <th scope="col" className="ins-num">
                    Days overdue
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.data.map((bill) => (
                  <tr key={bill.id}>
                    <td>{bill.party?.display_name || bill.vendor_id}</td>
                    <td>{bill.document_number || `Bill ${bill.id}`}</td>
                    <td>{formatDate(bill.document_date)}</td>
                    <td>{formatDate(bill.due_date)}</td>
                    <td
                      className="ins-num"
                      title={formatIndianRupees(bill.balance)}
                    >
                      {formatIndianRupees(bill.balance)}
                    </td>
                    <td>{agingBucketLabel(bill.aging_bucket)}</td>
                    <td className="ins-num">{bill.days_overdue ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.loadMoreError ? (
            <p className="ins-payables-error" role="alert">
              {state.loadMoreError}
            </p>
          ) : null}
          {state.nextCursor ? (
            <button
              type="button"
              className="ins-button ins-payables-load-more"
              onClick={() => void payableBills.loadMore()}
              disabled={state.loadingMore}
            >
              {state.loadingMore
                ? "Loading bills…"
                : state.loadMoreError
                  ? "Retry loading bills"
                  : "Load more bills"}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

function VendorJournalHistory({
  history,
}: {
  history: InsightsVendorJournalHistory;
}) {
  const { state } = history;
  if (state.status === "loading") {
    return (
      <p className="ins-empty" role="status">
        Loading vendor journal vouchers…
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <div className="ins-payables-error">
        <p role="alert">{state.message}</p>
        <button type="button" className="ins-button" onClick={history.retry}>
          Retry
        </button>
      </div>
    );
  }

  const vouchers = state.data.flatMap((vendor: VendorJournalGroup) =>
    vendor.vouchers.map((voucher) => ({
      vendorId: vendor.vendorId,
      vendorName: vendor.vendorName,
      voucher,
    })),
  );
  if (vouchers.length === 0) {
    return (
      <p className="ins-empty" role="status">
        No vendor journal vouchers were returned.
      </p>
    );
  }

  return (
    <div className="ins-table-scroll">
      <table className="ins-payables-table">
        <caption className="sr-only">
          Journal vouchers listed by vendor, not linked to individual payable
          bills.
        </caption>
        <thead>
          <tr>
            <th scope="col">Vendor</th>
            <th scope="col">JV number</th>
            <th scope="col">JV reference</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {vouchers.map(({ vendorId, vendorName, voucher }) => (
            <tr key={`${vendorId}-${voucher.id}`}>
              <td>{vendorName}</td>
              <td>{voucher.reference_no || "—"}</td>
              <td>{voucher.description || "—"}</td>
              <td>
                {voucher.status?.toLowerCase() === "draft" ? (
                  <span title="Reserved, not posted.">{voucher.status}</span>
                ) : (
                  voucher.status || "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Working capital                                                     */
/* ------------------------------------------------------------------ */

export function WorkingCapitalSection({
  model,
  permissions,
  payableBills,
  vendorJournalHistory,
}: SectionProps & {
  payableBills?: InsightsOutstandingPayables | null;
  vendorJournalHistory?: InsightsVendorJournalHistory | null;
}) {
  const asOf = model.context.asOf;
  const share = model.overdueShare;
  const sharePct = share ? share.share * 100 : 0;
  const gaugeTone =
    sharePct >= INSIGHT_THRESHOLDS.overdueSharePct
      ? "bad"
      : sharePct >= INSIGHT_THRESHOLDS.overdueSharePct / 2
        ? "warn"
        : "good";

  return (
    <>
      <SectionTitle
        id="ins-working-capital"
        title="Working capital quality"
        description="How old the money owed to and by the company is. These are balances at the as-of date."
      />
      <div className="ins-grid">
        <Panel
          id="ins-ar-title"
          title="Receivables aging"
          kind="balance"
          asOf={asOf}
          span={7}
          lead={
            model.receivables.state === "ok"
              ? `${formatIndianCompact(model.receivables.value)} owed by customers across ${model.receivables.invoiceCount ?? 0} invoices.`
              : undefined
          }
        >
          {model.receivablesAging.ok ? (
            <AgingColumns
              view={model.receivablesAging.value}
              name="Receivables"
            />
          ) : (
            <UnavailableNote reason={model.receivablesAging.reason} />
          )}
        </Panel>

        <Panel
          id="ins-overdue-title"
          title="Overdue share"
          kind="derived"
          span={5}
          lead="Overdue receivables ÷ total receivables, both at the as-of date."
        >
          {share ? (
            <div className="ins-gauge">
              <DonutGauge
                share={share.share}
                caption="of receivables are overdue"
                tone={gaugeTone}
              />
              <dl className="ins-gauge-facts">
                <div>
                  <dt>Overdue</dt>
                  <dd
                    className="ins-num"
                    title={formatIndianRupees(share.overdue)}
                  >
                    {formatIndianCompact(share.overdue)}
                  </dd>
                </div>
                <div>
                  <dt>Total receivables</dt>
                  <dd
                    className="ins-num"
                    title={formatIndianRupees(share.receivables)}
                  >
                    {formatIndianCompact(share.receivables)}
                  </dd>
                </div>
                {model.overdue.state === "ok" ? (
                  <div>
                    <dt>Overdue vs previous period</dt>
                    <dd>
                      <DeltaBadge
                        result={model.overdue.delta}
                        polarity="lower-better"
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : (
            <UnavailableNote
              title="Overdue share"
              reason={
                model.overdue.state === "unavailable"
                  ? model.overdue.reason
                  : model.receivables.state === "unavailable"
                    ? model.receivables.reason
                    : undefined
              }
            />
          )}
          {model.noDueDate.ok && model.noDueDate.value.count > 0 ? (
            <div className="ins-quality" role="note">
              <strong>Data quality</strong>
              <span>
                {model.noDueDate.value.count} invoice
                {model.noDueDate.value.count === 1 ? "" : "s"} (
                {formatIndianCompact(model.noDueDate.value.amount)}) have no due
                date, so their document date is used for aging. This is separate
                from overdue risk.
              </span>
              {can("sales.view", permissions) ? (
                <Link className="ins-link" to="/invoices">
                  Open invoices
                </Link>
              ) : null}
            </div>
          ) : null}
        </Panel>

        {can("payment.view", permissions) ? (
          <Panel
            id="ins-ap-title"
            title="Payables aging"
            kind="balance"
            asOf={asOf}
            span={12}
            lead={
              model.payables.state === "ok"
                ? `${formatIndianCompact(model.payables.value)} owed to vendors across ${model.payables.invoiceCount ?? 0} invoices. This is a balance, not an expense trend.`
                : undefined
            }
          >
            {model.payablesAging.ok ? (
              <AgingColumns view={model.payablesAging.value} name="Payables" />
            ) : (
              <UnavailableNote reason={model.payablesAging.reason} />
            )}
            {payableBills ? (
              <OutstandingPayablesDetails payableBills={payableBills} />
            ) : null}
          </Panel>
        ) : null}

        {can("party.view", permissions) &&
        can("accounting.view", permissions) &&
        vendorJournalHistory ? (
          <Panel
            id="ins-vendor-jv-title"
            title="Vendor journal vouchers"
            kind="balance"
            asOf={asOf}
            span={12}
            lead="JV history for the vendor directory, including vendors with no outstanding bills. These rows are not linked to individual bills."
          >
            <VendorJournalHistory history={vendorJournalHistory} />
          </Panel>
        ) : null}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

export function CustomerSection({ model, permissions }: SectionProps) {
  const { ref: customerRevealRef } = useInsightsReveal<HTMLDivElement>();
  const view = model.customers.ok ? model.customers.value : undefined;
  return (
    <>
      <SectionTitle
        id="ins-customers"
        title="Customer portfolio"
        description="Who holds the receivables. Shares are measured against total receivables, not against the customers listed."
      />
      <div className="ins-grid">
        <Panel
          id="ins-customers-title"
          title="Largest outstanding balances"
          kind="balance"
          asOf={model.context.asOf}
          span={12}
        >
          {!model.customers.ok ? (
            <UnavailableNote reason={model.customers.reason} />
          ) : !view || view.rows.length === 0 ? (
            <p className="ins-empty" role="status">
              No customers have an outstanding balance.
            </p>
          ) : (
            <>
              <div className="ins-table-scroll" ref={customerRevealRef}>
                <table className="ins-customers">
                  <caption className="sr-only">
                    Customers ranked by outstanding balance, with share of total
                    receivables.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Customer</th>
                      <th scope="col" className="ins-num">
                        Outstanding
                      </th>
                      <th scope="col">Share of receivables</th>
                      <th scope="col" className="ins-num">
                        Invoices
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((row, index) => (
                      <tr key={row.id}>
                        <th scope="row">
                          <span className="ins-rank">{index + 1}</span>
                          {can("party.view", permissions) ? (
                            <Link
                              className="ins-link ins-link--plain"
                              to={`/masters/parties/${row.id}`}
                            >
                              {row.name}
                            </Link>
                          ) : (
                            row.name
                          )}
                        </th>
                        <td
                          className="ins-num"
                          title={formatIndianRupees(row.exact)}
                        >
                          {formatIndianCompact(row.amount)}
                        </td>
                        <td>
                          <span className="ins-share">
                            <span
                              className="ins-share-track"
                              aria-hidden="true"
                            >
                              <span
                                style={
                                  {
                                    transform: `scaleX(${Math.min(1, row.share ?? 0)})`,
                                    "--ins-customer-scale": Math.min(
                                      1,
                                      row.share ?? 0,
                                    ),
                                    "--ins-customer-index": index,
                                  } as CSSProperties
                                }
                              />
                            </span>
                            <span className="ins-num">
                              {row.share === undefined
                                ? "—"
                                : formatPercent(row.share * 100)}
                            </span>
                          </span>
                        </td>
                        <td className="ins-num">{row.invoices ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="ins-customers-foot">
                {view.topShare !== undefined ? (
                  <p>
                    <strong>
                      Top {view.rows.length}:{" "}
                      {formatPercent(view.topShare * 100)}
                    </strong>{" "}
                    of total receivables
                    <KindTag kind="derived" />
                  </p>
                ) : null}
                {view.remainder !== undefined ? (
                  <p>
                    Not itemised by this list:{" "}
                    <strong>{formatIndianCompact(view.remainder)}</strong>
                  </p>
                ) : null}
                <p className="ins-muted">
                  Aging and payment behaviour per customer are not returned by
                  the current summary, so no customer health or likelihood to
                  pay is shown.
                </p>
              </div>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Controls and obligations                                            */
/* ------------------------------------------------------------------ */

export function ControlsSection({ model, permissions }: SectionProps) {
  const asOf = model.context.asOf;
  return (
    <>
      <SectionTitle
        id="ins-controls"
        title="Controls and obligations"
        description="Work waiting on people, liquidity at a point in time, and the feeds that are not live yet."
      />
      <div className="ins-grid">
        <Panel id="ins-controls-title" title="Workflow and liquidity" span={7}>
          <ul className="ins-ledger">
            <LedgerRow
              label="Pending approvals"
              hint="Awaiting approval, not yet posted"
              movement={model.pendingApprovals}
              polarity="lower-better"
              count
            />
            <li className="ins-ledger-row">
              <div>
                <span className="ins-ledger-label">Draft invoices</span>
                <span className="ins-ledger-hint">Not yet issued</span>
              </div>
              {model.draftInvoices.ok ? (
                <div className="ins-ledger-values">
                  <strong className="ins-num">
                    {model.draftInvoices.value.count}
                  </strong>
                  <span className="ins-ledger-prev">
                    {formatIndianCompact(model.draftInvoices.value.amount)}
                  </span>
                  {can("sales.view", permissions) ? (
                    <Link className="ins-link" to="/invoices">
                      View
                    </Link>
                  ) : null}
                </div>
              ) : (
                <UnavailableNote reason={model.draftInvoices.reason} />
              )}
            </li>
            <li className="ins-ledger-row">
              <div>
                <span className="ins-ledger-label">
                  Cash position <KindTag kind="balance" asOf={asOf} />
                </span>
                <span className="ins-ledger-hint">
                  Balance only. Not cash flow, inflows, outflows or a forecast.
                </span>
              </div>
              {model.cash.ok ? (
                <div className="ins-ledger-values">
                  <strong
                    className="ins-num"
                    title={formatIndianRupees(model.cash.value.exact)}
                  >
                    {formatIndianCompact(model.cash.value.exact)}
                  </strong>
                </div>
              ) : (
                <UnavailableNote reason={model.cash.reason} />
              )}
            </li>
            <li className="ins-ledger-row">
              <div>
                <span className="ins-ledger-label">
                  Estimated GST liability <KindTag kind="estimate" />
                </span>
                <span className="ins-ledger-hint">
                  {model.gst.ok
                    ? `${model.gst.value.basis} As of ${formatDate(model.gst.value.asOf)}.`
                    : "Not a filing amount."}
                </span>
              </div>
              {model.gst.ok ? (
                <div className="ins-ledger-values">
                  <strong
                    className="ins-num"
                    title={formatIndianRupees(model.gst.value.exact)}
                  >
                    {formatIndianCompact(model.gst.value.exact)}
                  </strong>
                </div>
              ) : (
                <UnavailableNote reason={model.gst.reason} />
              )}
            </li>
          </ul>
        </Panel>

        <Panel
          id="ins-feeds-title"
          title="Feeds not live yet"
          span={5}
          lead="These stay empty until the backend provides an authoritative source. Nothing is estimated in the browser."
        >
          <ul className="ins-feeds">
            {model.feeds.map((feed) => (
              <li key={feed.key}>
                <div>
                  <strong>{feed.label}</strong>
                  <span>{feed.description}</span>
                </div>
                <span
                  className={`ins-status ${feed.ok ? "ins-status--live" : ""}`}
                >
                  {feed.ok
                    ? feed.count !== undefined
                      ? `${feed.count} items`
                      : "Live"
                    : "Not available"}
                </span>
                {!feed.ok ? (
                  <p className="ins-feed-reason">
                    {unavailableReason(feed.reason)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="ins-muted">
            A prepared filing payload is not proof that a return was filed.
          </p>
        </Panel>
      </div>
    </>
  );
}
