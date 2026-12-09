import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError, newIdempotencyKey } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { formatFinanceTableDate } from "../../shared/lib/dateTime";
import {
  addMoney,
  compareMoney,
  formatIndianRupees,
  subtractMoney,
} from "../../shared/lib/money";
import { can, type Permission } from "../../shared/permissions";
import { getPartyDataSource } from "../masters/partyDataSource";
import type { Party } from "../masters/types";
import { getFinancialYearsDataSource } from "../admin/financialYearsDataSource";
import { getCompanySettingsDataSource } from "../admin/companySettingsDataSource";
import {
  getPaymentDataSource,
  type Payment,
  type PaymentMethod,
  type DepositAccount,
  type OutstandingRow,
} from "./paymentDataSource";
import {
  allocateAdvanceAndRefreshInvoices,
  createReceiptAndRefreshInvoices,
  invoiceRefreshErrorText,
} from "./paymentInvoiceRefresh";
import {
  allocateOldestFirst,
  type ReceiptInvoice,
} from "../prototypes/receiptAllocation";
import {
  getSalesDataSource,
  type SalesDocument,
} from "../sales/salesDataSource";
import {
  buildReceiptPdfHtml,
  generateFrontendPdfBlob,
  pdfFilename,
  printHtmlDocument,
} from "../sales/frontendPdf";
import { uploadGeneratedPdf } from "../sales/pdfUpload";
import { SavedPdfDocuments } from "../sales/SavedPdfDocuments";
import { MockModeBanner } from "../masters/MockModeBanner";
import "../prototypes/receipt.css";
import "../../shared/styles/financeTables.css";

const customerPartyTypes = ["customer", "both"] as const;
type CustomerPartyType = (typeof customerPartyTypes)[number];
type CustomerPartyPages = Record<CustomerPartyType, number>;
const defaultPaymentMethodLabels: Record<string, string> = {
  upi: "UPI",
  bank_transfer: "Bank transfer",
  credit_card: "Credit card",
  cheque: "Cheque",
  cash: "Cash",
  other: "Other",
};

function paymentMethodLabel(method: PaymentMethod): string {
  return (
    method.label?.trim() ||
    method.name?.trim() ||
    method.display_name?.trim() ||
    defaultPaymentMethodLabels[method.value] ||
    method.value
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toLocaleUpperCase())
  );
}

type Props = { companyId: string; permissions: Permission[] };

const monthNames = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

// Display only: 2026-11-27 -> 27 Nov 2026, without timezone conversion.
function displayDate(value: unknown): string {
  const text = String(value ?? "");
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const month = match ? monthNames[Number(match[2]) - 1] : undefined;
  return match && month ? `${match[3]} ${month} ${match[1]}` : text || "—";
}

function displayMethod(value: unknown): string {
  return value
    ? paymentMethodLabel({ value: String(value) } as PaymentMethod)
    : "—";
}

function displayPaymentStatus(status: string | null | undefined): string {
  if (!status) return "Status unavailable";
  if (status === "posted") return "Issued";
  return status
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

// Display only: shows how much of a receipt is allocated.
function AllocationMeter(props: { allocated: string; total: string }) {
  const ratio = Number(props.allocated) / Number(props.total);
  const percent = Number.isFinite(ratio)
    ? Math.min(Math.max(ratio, 0), 1) * 100
    : 0;
  return (
    <div className="receipt-meter" aria-hidden="true">
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

// Display only: avatar initials + a stable hue per customer name.
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function nameHue(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

// Display only: small icon for each payment method.
function MethodIcon({ method }: { method: string }) {
  const paths: Record<string, ReactElement> = {
    cash: (
      <>
        <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
        <circle cx="8" cy="8" r="2" />
      </>
    ),
    upi: <path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5" />,
    bank_transfer: (
      <path d="M2 6.5 8 3l6 3.5M3.5 7v5M6.5 7v5M9.5 7v5M12.5 7v5M2 13.5h12" />
    ),
    cheque: (
      <>
        <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
        <path d="M4 6.5h3M4 9.5h4M10 9.5h2" />
      </>
    ),
    credit_card: (
      <>
        <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
        <path d="M1.5 6.5h13" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {paths[method] ?? <circle cx="8" cy="8" r="5.5" />}
    </svg>
  );
}

type ReceiptListRow = {
  payment: Payment;
  id: string;
  number: string;
  date: string;
  customer: string;
  method: string;
  reference: string;
  amount: string;
  allocated: string;
  advance: string;
};

function toListRow(payment: Payment): ReceiptListRow {
  return {
    payment,
    id: String(payment.id),
    number: String(payment.number ?? payment.payment_number ?? ""),
    date: String(payment.payment_date ?? payment.date ?? ""),
    customer: String(payment.party?.display_name ?? payment.party_id ?? "—"),
    method: String(payment.payment_method ?? payment.method ?? ""),
    reference: String(payment.reference ?? ""),
    amount: String(payment.amount ?? "0.00"),
    allocated: String(payment.allocated_amount ?? "0.00"),
    advance: String(payment.unallocated_amount ?? "0.00"),
  };
}

function safeCompare(left: string, right: string): number {
  try {
    return compareMoney(left, right);
  } catch {
    return 0;
  }
}

function sumMoney(values: string[]): string {
  try {
    return values.reduce((sum, value) => addMoney(sum, value), "0.00");
  } catch {
    return "0.00";
  }
}

type AllocationFilter = "all" | "advance" | "settled";
type ReceiptColumn = "method" | "amount" | "allocation" | "advance" | "status";

const receiptColumnOptions: Array<{ value: ReceiptColumn; label: string }> = [
  { value: "method", label: "Method" },
  { value: "amount", label: "Amount" },
  { value: "allocation", label: "Allocation" },
  { value: "advance", label: "Advance" },
  { value: "status", label: "Status" },
];

export function ReceiptsListPage({ companyId, permissions }: Props) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const manage = can("payment.manage", permissions);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [allocationFilter, setAllocationFilter] =
    useState<AllocationFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [hiddenColumns, setHiddenColumns] = useState<Set<ReceiptColumn>>(
    () => new Set(),
  );
  const [columnsOpen, setColumnsOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) =>
        source.list(
          companyId,
          {
            direction: "receipt",
            party_id: searchParams.get("party_id") ?? undefined,
            status: "posted",
            from_date: searchParams.get("from_date") ?? undefined,
            to_date: searchParams.get("to_date") ?? undefined,
            per_page: "25",
          },
          controller.signal,
        ),
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setPayments(result.data);
        setPage(1);
      })
      .catch(
        (caught) => !controller.signal.aborted && setError(errorText(caught)),
      )
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [companyId, searchParams]);

  const rows = useMemo(() => payments.map(toListRow), [payments]);
  const methodOptions = useMemo(
    () => [...new Set(rows.map((row) => row.method).filter(Boolean))],
    [rows],
  );
  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (methodFilter !== "all" && row.method !== methodFilter) return false;
      const hasAdvance = safeCompare(row.advance, "0") > 0;
      if (allocationFilter === "advance" && !hasAdvance) return false;
      if (allocationFilter === "settled" && hasAdvance) return false;
      if (!needle) return true;
      return [row.number, row.customer, row.reference].some((text) =>
        text.toLowerCase().includes(needle),
      );
    });
  }, [rows, query, methodFilter, allocationFilter]);
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);
  const firstVisibleRow =
    visibleRows.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastVisibleRow = Math.min(page * pageSize, visibleRows.length);

  const totals = useMemo(() => {
    const received = sumMoney(visibleRows.map((row) => row.amount));
    const allocated = sumMoney(visibleRows.map((row) => row.allocated));
    const advance = sumMoney(visibleRows.map((row) => row.advance));
    const ratio = Number(allocated) / Number(received);
    return {
      received,
      allocated,
      advance,
      percent: Number.isFinite(ratio) ? Math.round(ratio * 100) : 0,
      advanceCount: visibleRows.filter(
        (row) => safeCompare(row.advance, "0") > 0,
      ).length,
    };
  }, [visibleRows]);

  const filtersActive =
    query.trim() !== "" || methodFilter !== "all" || allocationFilter !== "all";
  const showColumn = (column: ReceiptColumn) => !hiddenColumns.has(column);
  const toggleColumn = (column: ReceiptColumn) =>
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });
  const createButton = manage ? (
    <Link className="primary-button receipt-create" to="/money/receipts/new">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M8 3v10M3 8h10" />
      </svg>
      Record Payment
    </Link>
  ) : null;

  return (
    <section className="receipt-page">
      <MockModeBanner />
      {loading ? (
        <>
          {createButton ? (
            <div className="receipt-toolbar receipt-toolbar-end">
              {createButton}
            </div>
          ) : null}
          <div role="status" className="sr-only">
            Loading receipts…
          </div>
          <div className="receipt-kpis" aria-hidden="true">
            {[0, 1, 2, 3].map((item) => (
              <div className="receipt-kpi" key={item}>
                <span className="receipt-skeleton receipt-skeleton-sm" />
                <span className="receipt-skeleton receipt-skeleton-lg" />
              </div>
            ))}
          </div>
          <div className="receipt-card receipt-list-card" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <span
                className="receipt-skeleton receipt-skeleton-row"
                key={item}
              />
            ))}
          </div>
        </>
      ) : error ? (
        <>
          {createButton ? (
            <div className="receipt-toolbar receipt-toolbar-end">
              {createButton}
            </div>
          ) : null}
          <div role="alert" className="receipt-error-summary">
            {error}
          </div>
        </>
      ) : rows.length === 0 ? (
        <div className="receipt-state-panel receipt-empty finance-empty-state">
          <span className="receipt-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 16 16" focusable="false">
              <path d="M3 2.5h10v11l-2-1.2-1.5 1.2L8 12.3l-1.5 1.2L5 12.3 3 13.5z" />
              <path d="M5.5 6h5M5.5 8.5h3" />
            </svg>
          </span>
          <h2>No data found</h2>
          <p>Payments you record will appear here with their allocations.</p>
          {createButton}
        </div>
      ) : (
        <>
          <div className="receipt-kpis">
            <article className="receipt-kpi" data-tone="accent">
              <span className="receipt-kpi-icon" aria-hidden="true">
                <svg viewBox="0 0 16 16" focusable="false">
                  <path d="M8 2v8m0 0L5 7m3 3 3-3M3 13h10" />
                </svg>
              </span>
              <p className="receipt-kpi-label">Total received</p>
              <strong className="receipt-kpi-value">
                {formatIndianRupees(totals.received)}
              </strong>
              <small>
                {visibleRows.length}{" "}
                {visibleRows.length === 1 ? "receipt" : "receipts"}
              </small>
            </article>
            <article className="receipt-kpi" data-tone="success">
              <span className="receipt-kpi-icon" aria-hidden="true">
                <svg viewBox="0 0 16 16" focusable="false">
                  <path d="m3.5 8.5 3 3 6-7" />
                </svg>
              </span>
              <p className="receipt-kpi-label">Allocated to invoices</p>
              <strong className="receipt-kpi-value">
                {formatIndianRupees(totals.allocated)}
              </strong>
              <small>{totals.percent}% of received amount</small>
            </article>
            <article className="receipt-kpi" data-tone="warning">
              <span className="receipt-kpi-icon" aria-hidden="true">
                <svg viewBox="0 0 16 16" focusable="false">
                  <circle cx="8" cy="8" r="5.5" />
                  <path d="M8 5v3.2l2 1.3" />
                </svg>
              </span>
              <p className="receipt-kpi-label">Advance held</p>
              <strong className="receipt-kpi-value">
                {formatIndianRupees(totals.advance)}
              </strong>
              <small>
                {totals.advanceCount === 0
                  ? "Nothing waiting to be allocated"
                  : `${totals.advanceCount} ${totals.advanceCount === 1 ? "receipt" : "receipts"} to allocate`}
              </small>
            </article>
            <article
              className="receipt-kpi receipt-kpi-meter"
              data-tone="neutral"
            >
              <p className="receipt-kpi-label">Allocation progress</p>
              <strong className="receipt-kpi-value">{totals.percent}%</strong>
              <AllocationMeter
                allocated={totals.allocated}
                total={totals.received}
              />
              <small>Allocated vs received</small>
            </article>
          </div>

          <div className="receipt-toolbar">
            <label className="receipt-search">
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.5 10.5 3 3" />
              </svg>
              <span className="sr-only">Search receipts</span>
              <input
                className="finance-control"
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search number, customer or reference"
              />
            </label>
            <div
              className="receipt-segment"
              role="group"
              aria-label="Allocation"
            >
              {(
                [
                  ["all", "All"],
                  ["advance", "Has Advance"],
                  ["settled", "Fully Allocated"],
                ] as Array<[AllocationFilter, string]>
              ).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={allocationFilter === value}
                  onClick={() => {
                    setAllocationFilter(value);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="receipt-filter-select">
              <span className="sr-only">Payment Method</span>
              <select
                className="finance-control"
                value={methodFilter}
                onChange={(event) => {
                  setMethodFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Methods</option>
                {methodOptions.map((value) => (
                  <option key={value} value={value}>
                    {displayMethod(value)}
                  </option>
                ))}
              </select>
            </label>
            {filtersActive ? (
              <button
                type="button"
                className="receipt-clear-filters"
                onClick={() => {
                  setQuery("");
                  setMethodFilter("all");
                  setAllocationFilter("all");
                  setPage(1);
                }}
              >
                Clear
              </button>
            ) : null}
            <span className="receipt-toolbar-spacer" />
            <div className="invoice-controls-right">
              <div className="invoice-menu">
                <button
                  type="button"
                  className="invoice-control-button"
                  aria-haspopup="menu"
                  aria-expanded={columnsOpen}
                  onClick={() => setColumnsOpen((open) => !open)}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <path d="M3 3h14v14H3zM8 3v14m4-14v14" />
                  </svg>
                  Columns
                  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </button>
                {columnsOpen ? (
                  <div className="invoice-menu-panel" role="menu">
                    {receiptColumnOptions.map((option) => (
                      <label
                        key={option.value}
                        className="invoice-menu-checkbox"
                      >
                        <input
                          type="checkbox"
                          checked={showColumn(option.value)}
                          onChange={() => toggleColumn(option.value)}
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            {createButton}
          </div>

          <div className="receipt-card receipt-list-card">
            {visibleRows.length === 0 ? (
              <div className="receipt-state-panel finance-empty-state">
                <h3>No data found</h3>
                <p>Try a different search or clear the filters.</p>
              </div>
            ) : (
              <div className="receipt-table-scroll finance-table-scroll">
                <table className="receipt-table receipt-list-table finance-table">
                  <thead>
                    <tr>
                      <th>Payment Number</th>
                      <th>Date</th>
                      <th>Customer</th>
                      {showColumn("method") ? <th>Method</th> : null}
                      {showColumn("amount") ? (
                        <th className="receipt-numeric">Amount</th>
                      ) : null}
                      {showColumn("allocation") ? <th>Allocation</th> : null}
                      {showColumn("advance") ? (
                        <th className="receipt-numeric">Advance</th>
                      ) : null}
                      {showColumn("status") ? (
                        <th className="column-status">Status</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => {
                      const hasAdvance = safeCompare(row.advance, "0") > 0;
                      const hue = nameHue(row.customer);
                      return (
                        <tr
                          key={row.id}
                          className="receipt-list-row"
                          onClick={(event) => {
                            if ((event.target as HTMLElement).closest("a"))
                              return;
                            navigate(
                              `/money/receipts/${encodeURIComponent(row.id)}`,
                            );
                          }}
                        >
                          <td>
                            <Link
                              className="receipt-number"
                              to={`/money/receipts/${encodeURIComponent(row.id)}`}
                            >
                              {row.number}
                            </Link>
                          </td>
                          <td className="receipt-date-cell">
                            {formatFinanceTableDate(row.date)}
                          </td>
                          <td>
                            <div className="receipt-customer-cell">
                              <span
                                className="receipt-avatar"
                                style={{ "--h": hue } as CSSProperties}
                                aria-hidden="true"
                              >
                                {initials(row.customer)}
                              </span>
                              <span className="receipt-customer-name">
                                {row.customer}
                              </span>
                            </div>
                          </td>
                          {showColumn("method") ? (
                            <td>
                              <div className="receipt-method-cell">
                                <span
                                  className="receipt-method"
                                  data-method={row.method}
                                >
                                  <MethodIcon method={row.method} />
                                  {displayMethod(row.method)}
                                </span>
                                <small>{row.reference || "No reference"}</small>
                              </div>
                            </td>
                          ) : null}
                          {showColumn("amount") ? (
                            <td className="receipt-numeric receipt-amount-cell">
                              {formatIndianRupees(row.amount)}
                            </td>
                          ) : null}
                          {showColumn("allocation") ? (
                            <td>
                              <div className="receipt-alloc-cell">
                                <AllocationMeter
                                  allocated={row.allocated}
                                  total={row.amount}
                                />
                                <small>
                                  {formatIndianRupees(row.allocated)} allocated
                                </small>
                              </div>
                            </td>
                          ) : null}
                          {showColumn("advance") ? (
                            <td
                              className={`receipt-numeric receipt-advance-cell${hasAdvance ? " has-advance" : ""}`}
                            >
                              {hasAdvance ? (
                                <span className="receipt-advance-pill">
                                  {formatIndianRupees(row.advance)}
                                </span>
                              ) : (
                                <span className="receipt-zero">—</span>
                              )}
                            </td>
                          ) : null}
                          {showColumn("status") ? (
                            <td className="column-status">
                              <span
                                className="receipt-status finance-status"
                                data-status={row.payment.status}
                              >
                                {displayPaymentStatus(row.payment.status)}
                              </span>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <footer className="receipt-list-footer finance-pagination">
              <p>
                Showing {firstVisibleRow}-{lastVisibleRow} of{" "}
                {visibleRows.length} latest payments
              </p>
              <label>
                <span>Rows per page</span>
                <select
                  className="finance-control"
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {[10, 25].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <div className="finance-page-controls">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {page} of {pageCount}
                </span>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={page >= pageCount}
                  onClick={() =>
                    setPage((current) => Math.min(pageCount, current + 1))
                  }
                >
                  Next
                </button>
              </div>
            </footer>
          </div>
        </>
      )}
    </section>
  );
}

export function ReceiptDetailPage({ companyId, permissions }: Props) {
  const { id } = useParams();
  const manage = can("payment.manage", permissions);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [allocateOpen, setAllocateOpen] = useState(false);
  const [allocateDate, setAllocateDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [allocateValues, setAllocateValues] = useState<Record<string, string>>(
    {},
  );
  const [outstanding, setOutstanding] = useState<OutstandingRow[]>([]);
  const [saveError, setSaveError] = useState("");
  const [invoiceRefreshError, setInvoiceRefreshError] = useState("");
  const [busy, setBusy] = useState(false);
  const [allocationAttemptKey, setAllocationAttemptKey] = useState("");
  const [allocationAttemptBody, setAllocationAttemptBody] = useState("");
  const [allocationConflict, setAllocationConflict] = useState("");
  const [receiptPdfAction, setReceiptPdfAction] = useState<
    "preview" | "download" | null
  >(null);
  const [receiptPdfError, setReceiptPdfError] = useState("");
  const [receiptPdfNotice, setReceiptPdfNotice] = useState("");
  const [savedPdfReloadKey, setSavedPdfReloadKey] = useState(0);
  const [invoiceDetails, setInvoiceDetails] = useState<{
    key: string;
    byId: Record<string, { document?: SalesDocument; error?: string }>;
  } | null>(null);
  const allocationInvoiceIds = useMemo(
    () => [
      ...new Set(
        (payment?.allocations ?? [])
          .map(allocationInvoiceId)
          .filter((documentId): documentId is string => Boolean(documentId)),
      ),
    ],
    [payment?.allocations],
  );
  const invoiceDetailsKey = JSON.stringify([
    companyId,
    payment?.id,
    allocationInvoiceIds,
  ]);
  const currentInvoiceDetails =
    invoiceDetails?.key === invoiceDetailsKey ? invoiceDetails.byId : {};

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) => source.get(companyId, id, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) setPayment(result);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, id]);

  useEffect(() => {
    if (!payment?.id || allocationInvoiceIds.length === 0) return;
    const controller = new AbortController();
    const loadInvoiceDetails = async () => {
      const source = await getSalesDataSource();
      const byId: Record<string, { document?: SalesDocument; error?: string }> =
        {};
      let nextIndex = 0;
      const loadNext = async () => {
        while (
          !controller.signal.aborted &&
          nextIndex < allocationInvoiceIds.length
        ) {
          const documentId = allocationInvoiceIds[nextIndex];
          nextIndex += 1;
          try {
            byId[documentId] = {
              document: await source.get(
                companyId,
                documentId,
                controller.signal,
              ),
            };
          } catch (caught) {
            if (controller.signal.aborted) return;
            byId[documentId] = { error: errorText(caught) };
          }
        }
      };
      await Promise.all(
        Array.from(
          { length: Math.min(allocationInvoiceIds.length, 5) },
          loadNext,
        ),
      );
      if (!controller.signal.aborted) {
        setInvoiceDetails({ key: invoiceDetailsKey, byId });
      }
    };
    void loadInvoiceDetails().catch((caught: unknown) => {
      if (controller.signal.aborted) return;
      setInvoiceDetails({
        key: invoiceDetailsKey,
        byId: Object.fromEntries(
          allocationInvoiceIds.map((documentId) => [
            documentId,
            { error: errorText(caught) },
          ]),
        ),
      });
    });
    return () => controller.abort();
  }, [allocationInvoiceIds, companyId, invoiceDetailsKey, payment?.id]);
  useEffect(() => {
    if (!allocateOpen || !payment?.party_id) return;
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) =>
        source.outstanding(
          companyId,
          {
            direction: "receivable",
            party_id: String(payment.party_id),
            as_of_date: allocateDate,
            per_page: "100",
          },
          controller.signal,
        ),
      )
      .then(
        (result) => !controller.signal.aborted && setOutstanding(result.data),
      )
      .catch(
        (caught) =>
          !controller.signal.aborted && setSaveError(errorText(caught)),
      );
    return () => controller.abort();
  }, [allocateOpen, companyId, payment?.party_id, allocateDate]);

  const allocationTotal = outstanding
    .flatMap((row) => {
      const documentId = String(row.document_id ?? row.invoice_id ?? row.id);
      const value = allocateValues[documentId];
      return value &&
        /^\d+(?:\.\d{1,2})?$/.test(value) &&
        compareMoney(value, "0") > 0
        ? [value]
        : [];
    })
    .reduce((sum, value) => addMoney(sum, value), "0.00");
  const advance = payment?.unallocated_amount ?? "0.00";
  const invalidAllocations = outstanding.some((row) => {
    const documentId = String(row.document_id ?? row.invoice_id ?? row.id);
    const value = allocateValues[documentId]?.trim();
    return Boolean(
      value &&
      (!/^\d+(?:\.\d{1,2})?$/.test(value) ||
        compareMoney(value, "0") <= 0 ||
        compareMoney(value, row.balance ?? "0.00") > 0),
    );
  });
  const saveAllocation = async () => {
    if (!id || !payment || busy) return;
    if (invalidAllocations) {
      setSaveError("Enter a positive amount within each invoice's balance.");
      return;
    }
    if (allocationTotal === "0.00") {
      setSaveError("Enter an amount to allocate.");
      return;
    }
    if (compareMoney(allocationTotal, advance) > 0) {
      setSaveError(`Cannot exceed advance of ${advance}`);
      return;
    }
    setBusy(true);
    setSaveError("");
    setAllocationConflict("");
    const input = {
      financial_year_id: String(payment.financial_year_id ?? ""),
      allocation_date: allocateDate,
      allocations: outstanding.flatMap((row) => {
        const document_id = String(row.document_id ?? row.invoice_id ?? row.id);
        const amount = allocateValues[document_id];
        return amount?.trim() &&
          /^\d+(?:\.\d{1,2})?$/.test(amount) &&
          compareMoney(amount, "0") > 0
          ? [{ document_id, amount }]
          : [];
      }),
    };
    const serialized = JSON.stringify(input);
    const key =
      allocationAttemptKey && allocationAttemptBody === serialized
        ? allocationAttemptKey
        : newIdempotencyKey();
    setAllocationAttemptKey(key);
    setAllocationAttemptBody(serialized);
    try {
      const { payment: result, refreshError } =
        await allocateAdvanceAndRefreshInvoices(companyId, id, input, key);
      setPayment(result);
      setAllocateOpen(false);
      setAllocateValues({});
      setAllocationAttemptKey("");
      setAllocationAttemptBody("");
      if (refreshError) {
        setInvoiceRefreshError(
          `Allocation saved, but invoice details could not be refreshed: ${invoiceRefreshErrorText(refreshError)}`,
        );
      } else {
        setInvoiceRefreshError("");
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setAllocationConflict(getApiErrorMessage(caught));
      } else {
        setSaveError(errorText(caught));
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading)
    return (
      <section className="receipt-state-panel" role="status">
        Loading receipt…
      </section>
    );
  if (error)
    return (
      <section className="receipt-error-summary" role="alert">
        {error}
      </section>
    );
  if (!payment)
    return (
      <section className="receipt-error-summary" role="alert">
        Receipt not found.
      </section>
    );
  const allocationRows = payment.allocations ?? [];
  const allocationBreakdownTotal = addMoney(
    ...allocationRows.map((row) => row.amount ?? "0.00"),
  );
  const allocatedAmount = payment.allocated_amount ?? allocationBreakdownTotal;
  const unallocatedAmount =
    payment.unallocated_amount ??
    (payment.amount !== undefined
      ? subtractMoney(payment.amount, allocatedAmount)
      : undefined);
  const allocationBreakdownMismatch =
    payment.allocated_amount !== undefined &&
    compareMoney(payment.allocated_amount, allocationBreakdownTotal) !== 0;
  const receiptTotalsMismatch =
    payment.amount !== undefined &&
    (compareMoney(allocatedAmount, payment.amount) > 0 ||
      (unallocatedAmount !== undefined &&
        compareMoney(
          addMoney(allocatedAmount, unallocatedAmount),
          payment.amount,
        ) !== 0));
  const outputReceiptPdf = async (action: "preview" | "download") => {
    if (receiptPdfAction) return;
    setReceiptPdfAction(action);
    setReceiptPdfError("");
    setReceiptPdfNotice("");
    let pdfGenerated = false;
    let uploadStarted = false;
    try {
      const settings = getCompanySettingsDataSource();
      const [company, seller] = await Promise.all([
        settings.getProfile(companyId),
        settings.getSellerSettings(companyId),
      ]);
      const party = payment.party_id
        ? await (
            await getPartyDataSource()
          ).get(companyId, String(payment.party_id))
        : payment.party;
      const html = buildReceiptPdfHtml(
        {
          payment: {
            ...payment,
            party,
            allocated_amount: allocatedAmount,
            unallocated_amount: unallocatedAmount,
          },
        },
        { ...company, ...seller },
        companyId,
      );
      if (action === "download") {
        const pdf = await generateFrontendPdfBlob(html);
        pdfGenerated = true;
        await printHtmlDocument(html);
        uploadStarted = true;
        const filename = pdfFilename(
          payment.number ?? payment.payment_number,
          "receipt",
        );
        const upload = await uploadGeneratedPdf(
          companyId,
          pdf,
          filename,
          "receipt",
          payment.id,
        );
        setSavedPdfReloadKey((current) => current + 1);
        setReceiptPdfNotice(
          upload.emailSent
            ? "Receipt PDF uploaded and emailed."
            : "PDF uploaded; no email was sent because no recipient is available",
        );
      } else {
        await printHtmlDocument(html);
      }
    } catch (caught) {
      const operation =
        action === "preview"
          ? "prepare receipt preview"
          : uploadStarted
            ? "upload receipt PDF"
            : pdfGenerated
              ? "prepare receipt preview"
              : "generate receipt PDF";
      setReceiptPdfError(`Could not ${operation}: ${errorText(caught)}`);
    } finally {
      setReceiptPdfAction(null);
    }
  };
  return (
    <section className="receipt-page">
      <MockModeBanner />
      <header className="page-header">
        <div>
          <nav className="receipt-breadcrumb" aria-label="Breadcrumb">
            <Link to="/money/receipts">Record Payment</Link>
          </nav>
          <h1>{payment.number ?? payment.payment_number}</h1>
          <p className="receipt-subtitle">
            Issued receipts cannot be edited or deleted.
          </p>
        </div>
        <div className="receipt-detail-actions">
          {can("output.view", permissions) ? (
            <>
              <button
                type="button"
                className="ghost-button"
                disabled={receiptPdfAction !== null}
                onClick={() => void outputReceiptPdf("preview")}
              >
                {receiptPdfAction === "preview"
                  ? "Preparing preview…"
                  : "Preview receipt"}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={receiptPdfAction !== null}
                onClick={() => void outputReceiptPdf("download")}
              >
                {receiptPdfAction === "download"
                  ? "Preparing PDF…"
                  : "Download PDF"}
              </button>
            </>
          ) : null}
          {manage &&
          compareMoney(payment.unallocated_amount ?? "0.00", "0.00") > 0 ? (
            <button
              type="button"
              className="primary-button"
              onClick={() => setAllocateOpen(true)}
            >
              Allocate advance
            </button>
          ) : null}
        </div>
      </header>
      {receiptPdfError ? <p role="alert">{receiptPdfError}</p> : null}
      {receiptPdfNotice ? <p role="status">{receiptPdfNotice}</p> : null}
      <SavedPdfDocuments
        companyId={companyId}
        documentType="receipt"
        documentId={payment.id}
        preferredDownloadName={pdfFilename(
          payment.number ?? payment.payment_number ?? payment.id,
          "receipt",
        )}
        reloadKey={savedPdfReloadKey}
      />
      {invoiceRefreshError ? <p role="alert">{invoiceRefreshError}</p> : null}
      {allocationBreakdownMismatch ? (
        <p role="alert">
          Receipt totals report {formatIndianRupees(allocatedAmount)} allocated,
          but the listed invoice allocations total{" "}
          {formatIndianRupees(allocationBreakdownTotal)}. Verify the receipt
          allocation details before relying on invoice balances.
        </p>
      ) : null}
      {receiptTotalsMismatch ? (
        <p role="alert">
          The received, allocated, and advance amounts do not reconcile to the
          receipt total. Verify the issued receipt before relying on these
          balances.
        </p>
      ) : null}
      <div className="receipt-detail-grid">
        <div className="receipt-detail-main">
          <section className="receipt-card">
            <h2>Allocations</h2>
            <p className="receipt-subtitle">
              Applied is the amount from this receipt. Invoice balances are
              current balances loaded from the invoice.
            </p>
            <div className="receipt-table-scroll">
              <table className="receipt-table is-compact receipt-allocation-detail-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th className="receipt-numeric">Invoice total</th>
                    <th className="receipt-numeric">Applied</th>
                    <th className="receipt-numeric">Paid to date</th>
                    <th className="receipt-numeric">Current balance</th>
                    <th>Payment state</th>
                  </tr>
                </thead>
                <tbody>
                  {allocationRows.map((row, index) => {
                    const documentId = allocationInvoiceId(row);
                    const linkedInvoice =
                      row.document ?? row.invoice ?? row.sales_document;
                    const loadedInvoice = documentId
                      ? currentInvoiceDetails[documentId]?.document
                      : undefined;
                    const invoiceNumber =
                      loadedInvoice?.document_number ??
                      loadedInvoice?.number ??
                      linkedInvoice?.document_number ??
                      linkedInvoice?.invoice_number ??
                      linkedInvoice?.number ??
                      row.document_number ??
                      row.invoice_number ??
                      row.number;
                    const total =
                      loadedInvoice?.totals?.grand_total ??
                      linkedInvoice?.grand_total ??
                      linkedInvoice?.total ??
                      row.grand_total ??
                      row.total;
                    const paidAmount =
                      loadedInvoice?.paid_amount ??
                      linkedInvoice?.paid_amount ??
                      row.paid_amount;
                    const balance =
                      loadedInvoice?.balance ??
                      linkedInvoice?.balance ??
                      row.balance;
                    const invoiceLoad = documentId
                      ? currentInvoiceDetails[documentId]
                      : undefined;
                    const paymentState =
                      balance === undefined
                        ? "Unavailable"
                        : compareMoney(balance, "0") <= 0
                          ? "Paid"
                          : paidAmount === undefined
                            ? "Unavailable"
                            : compareMoney(paidAmount, "0") > 0
                              ? "Partially paid"
                              : "Unpaid";
                    return (
                      <tr
                        key={
                          row.id ??
                          documentId ??
                          `${invoiceNumber ?? "allocation"}-${index}`
                        }
                      >
                        <td>
                          {documentId ? (
                            <Link
                              to={`/invoices/${encodeURIComponent(documentId)}`}
                            >
                              {invoiceNumber ?? `Invoice ${documentId}`}
                            </Link>
                          ) : (
                            <span>
                              {invoiceNumber ?? "Invoice reference unavailable"}
                            </span>
                          )}
                          {!documentId ? (
                            <small className="receipt-field-error" role="alert">
                              Invoice ID was not returned; a safe invoice link
                              cannot be created.
                            </small>
                          ) : invoiceLoad && "error" in invoiceLoad ? (
                            <small className="receipt-field-error" role="alert">
                              Current invoice details could not be loaded:{" "}
                              {invoiceLoad.error}
                            </small>
                          ) : !invoiceLoad ? (
                            <small role="status">
                              Loading current invoice details…
                            </small>
                          ) : null}
                        </td>
                        <td className="receipt-numeric">
                          {total !== undefined
                            ? formatIndianRupees(total)
                            : "Unavailable"}
                        </td>
                        <td className="receipt-numeric">
                          {row.amount !== undefined
                            ? formatIndianRupees(row.amount)
                            : "Unavailable"}
                        </td>
                        <td className="receipt-numeric">
                          {paidAmount !== undefined
                            ? formatIndianRupees(paidAmount)
                            : "Unavailable"}
                        </td>
                        <td className="receipt-numeric">
                          {balance !== undefined
                            ? formatIndianRupees(balance)
                            : "Unavailable"}
                        </td>
                        <td>
                          <span
                            className="receipt-status"
                            data-status={paymentState.toLowerCase()}
                          >
                            {paymentState}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {allocationRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="receipt-empty-cell">
                        No invoice allocations were returned for this receipt.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {allocationRows.length === 0 &&
            compareMoney(allocatedAmount, "0") > 0 ? (
              <p role="alert">
                The receipt reports {formatIndianRupees(allocatedAmount)} as
                allocated, but no invoice references were returned. Invoice
                links and balances cannot be verified.
              </p>
            ) : allocationRows.length === 0 ? (
              <p role="status">
                No invoice is linked.{" "}
                {unallocatedAmount !== undefined
                  ? `${formatIndianRupees(unallocatedAmount)} remains as customer advance.`
                  : "The remaining advance amount is unavailable."}
              </p>
            ) : null}
          </section>
          <section className="receipt-card">
            <h2>Issued journal</h2>
            <p>
              {payment.journal?.number ?? "—"} ·{" "}
              {payment.journal?.status === "posted"
                ? "Issued"
                : (payment.journal?.status ?? "Issued")}
            </p>
          </section>
        </div>
        <section className="receipt-card receipt-detail-facts">
          <h2>Details</h2>
          <dl className="receipt-customer-facts">
            <div>
              <dt>Amount received</dt>
              <dd>
                {payment.amount !== undefined
                  ? formatIndianRupees(payment.amount)
                  : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Allocated</dt>
              <dd>{formatIndianRupees(allocatedAmount)}</dd>
            </div>
            <div>
              <dt>Advance</dt>
              <dd>
                {unallocatedAmount !== undefined
                  ? formatIndianRupees(unallocatedAmount)
                  : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Payment date</dt>
              <dd>{displayDate(payment.payment_date ?? payment.date)}</dd>
            </div>
            <div>
              <dt>Customer</dt>
              <dd>{payment.party?.display_name ?? payment.party_id}</dd>
            </div>
            <div>
              <dt>Payment Method</dt>
              <dd>{displayMethod(payment.payment_method ?? payment.method)}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd>{payment.reference ?? "—"}</dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>{payment.account?.name ?? payment.account_id ?? "—"}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="receipt-status" data-status={payment.status}>
                  {displayPaymentStatus(payment.status)}
                </span>
              </dd>
            </div>
          </dl>
        </section>
      </div>
      {allocateOpen ? (
        <div className="receipt-dialog-backdrop">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="advance-title"
            className="receipt-result"
          >
            <h2 id="advance-title">Allocate advance</h2>
            <label className="receipt-field">
              <span>Allocation date</span>
              <input
                type="date"
                value={allocateDate}
                onChange={(event) => setAllocateDate(event.target.value)}
              />
            </label>
            <table className="receipt-table is-compact">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th className="receipt-numeric">Balance</th>
                  <th>Allocate</th>
                </tr>
              </thead>
              <tbody>
                {outstanding.map((row) => {
                  const documentId = String(
                    row.document_id ?? row.invoice_id ?? row.id,
                  );
                  const balance = row.balance ?? "0.00";
                  const value = allocateValues[documentId] ?? "";
                  const rowError = value
                    ? !/^\d+(?:\.\d{1,2})?$/.test(value) ||
                      compareMoney(value, "0") <= 0
                      ? "Enter a positive amount."
                      : compareMoney(value, balance) > 0
                        ? `Cannot exceed balance of Rs ${balance}`
                        : ""
                    : "";
                  return (
                    <tr key={documentId}>
                      <td>
                        <Link
                          to={`/invoices/${encodeURIComponent(documentId)}`}
                        >
                          {row.document_number ?? row.number}
                        </Link>
                      </td>
                      <td className="receipt-numeric">
                        {formatIndianRupees(balance)}
                      </td>
                      <td>
                        <input
                          className="receipt-allocation-input"
                          inputMode="decimal"
                          aria-label={`Allocate to ${row.document_number ?? row.number}`}
                          aria-invalid={Boolean(rowError)}
                          value={value}
                          onChange={(event) =>
                            setAllocateValues((current) => ({
                              ...current,
                              [documentId]: event.target.value,
                            }))
                          }
                        />
                        {rowError ? (
                          <small className="receipt-field-error">
                            {rowError}
                          </small>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {allocationConflict ? (
              <p role="alert">
                {allocationConflict}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAllocationAttemptKey("");
                    setAllocationAttemptBody("");
                    setAllocationConflict("");
                  }}
                >
                  Start a new allocation
                </button>
              </p>
            ) : null}
            {saveError ? <p role="alert">{saveError}</p> : null}
            <div className="receipt-allocation-actions">
              <button
                type="button"
                className="ghost-button"
                onClick={() => setAllocateOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={
                  busy ||
                  invalidAllocations ||
                  allocationTotal === "0.00" ||
                  compareMoney(allocationTotal, advance) > 0
                }
                onClick={() => void saveAllocation()}
              >
                Allocate
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function errorText(error: unknown): string {
  return getApiErrorMessage(error, "The request could not be completed.");
}

function normalizeOutstandingRow(row: OutstandingRow): ReceiptInvoice {
  return {
    id: String(row.document_id ?? row.invoice_id ?? row.id),
    number: row.document_number ?? row.number ?? "",
    customerId: String(row.party_id ?? ""),
    invoiceDate: row.document_date ?? row.invoice_date ?? "",
    dueDate: row.due_date ?? row.document_date ?? row.invoice_date ?? "",
    total: row.grand_total ?? row.total ?? "0.00",
    balance: row.balance ?? "0.00",
    status: "issued",
  };
}

type ReceiptAllocation = Payment["allocations"][number];

function allocationInvoiceId(
  allocation: ReceiptAllocation,
): string | undefined {
  return (
    allocation.document_id ??
    allocation.invoice_id ??
    allocation.document?.id ??
    allocation.document?.document_id ??
    allocation.invoice?.id ??
    allocation.invoice?.document_id ??
    allocation.sales_document?.id ??
    allocation.sales_document?.document_id
  );
}

type ReceiptFormPageProps = Props & {
  embedded?: boolean;
  shellPageHeader?: boolean;
  initialPartyId?: string;
  initialInvoiceId?: string;
  initialAmount?: string;
  onCancel?: () => void;
  onComplete?: () => void;
};

export function ReceiptFormPage({
  companyId,
  permissions,
  embedded = false,
  shellPageHeader = false,
  initialPartyId,
  initialInvoiceId,
  initialAmount,
  onCancel,
  onComplete,
}: ReceiptFormPageProps) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const manage = can("payment.manage", permissions);
  const accounting = can("accounting.view", permissions);
  const today = new Date().toISOString().slice(0, 10);
  const [partyQuery, setPartyQuery] = useState("");
  const [parties, setParties] = useState<Party[]>([]);
  const [partyPages, setPartyPages] = useState<CustomerPartyPages>({
    customer: 1,
    both: 1,
  });
  const [partyLastPages, setPartyLastPages] = useState<CustomerPartyPages>({
    customer: 1,
    both: 1,
  });
  const [partyLoading, setPartyLoading] = useState(true);
  const [partyLookupError, setPartyLookupError] = useState("");
  const [partyLoadAttempt, setPartyLoadAttempt] = useState(0);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [activePartyIndex, setActivePartyIndex] = useState(-1);
  const [party, setParty] = useState<Party | null>(null);
  const [partyId, setPartyId] = useState(
    initialPartyId ?? params.get("party_id") ?? "",
  );
  const [receiptDate, setReceiptDate] = useState(today);
  const [years, setYears] = useState<
    Array<{
      id: string;
      name: string;
      start_date: string;
      end_date: string;
      status: string;
    }>
  >([]);
  const [yearId, setYearId] = useState("");
  const [accountResult, setAccountResult] = useState<{
    companyId: string;
    accounts: DepositAccount[];
  } | null>(null);
  const [accountSelection, setAccountSelection] = useState<{
    companyId: string;
    method: string;
    accountId: string;
  } | null>(null);
  const [paymentMethodResult, setPaymentMethodResult] = useState<{
    key: string;
    methods: PaymentMethod[];
    error: string;
  } | null>(null);
  const [method, setMethod] = useState("");
  const [methodLoadAttempt, setMethodLoadAttempt] = useState(0);
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(
    initialAmount ?? params.get("amount") ?? "",
  );
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<ReceiptInvoice[]>([]);
  const [invoicesLoadedFor, setInvoicesLoadedFor] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [attemptKey, setAttemptKey] = useState("");
  const [attemptBody, setAttemptBody] = useState("");
  const [conflict, setConflict] = useState("");
  const [retrySeconds, setRetrySeconds] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const customerPickerRef = useRef<HTMLDivElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const confirmReturnFocusRef = useRef<HTMLElement | null>(null);
  const accounts =
    accounting && accountResult?.companyId === companyId
      ? accountResult.accounts
      : [];
  const paymentMethodRequestKey = JSON.stringify([
    companyId,
    methodLoadAttempt,
  ]);
  const currentPaymentMethodResult =
    paymentMethodResult?.key === paymentMethodRequestKey
      ? paymentMethodResult
      : null;
  const paymentMethods = currentPaymentMethodResult?.methods ?? [];
  const methodLoading = currentPaymentMethodResult === null;
  const methodError = currentPaymentMethodResult?.error ?? "";

  useEffect(() => {
    let active = true;
    void getFinancialYearsDataSource()
      .then(async (source) => {
        const list = await source.list(companyId);
        if (active) {
          const open = list.filter((year) => year.status === "open");
          setYears(open);
          const selected =
            open.find(
              (year) =>
                receiptDate >= year.start_date && receiptDate <= year.end_date,
            ) ??
            open.find((year) => year.is_current) ??
            open[0];
          setYearId(selected?.id ?? "");
        }
      })
      .catch((caught) => active && setError(errorText(caught)));
    return () => {
      active = false;
    };
  }, [companyId, receiptDate]);

  useEffect(() => {
    const query = partyQuery.trim();
    const searchQuery = query.length >= 2 ? query : undefined;
    const firstPage = partyPages.customer === 1 && partyPages.both === 1;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setPartyLoading(true);
        setPartyLookupError("");
        void getPartyDataSource()
          .then((source) =>
            Promise.all(
              customerPartyTypes.map((type) =>
                source.list(
                  companyId,
                  {
                    q: searchQuery,
                    type,
                    is_active: true,
                    per_page: 100,
                    page: partyPages[type],
                  },
                  controller.signal,
                ),
              ),
            ),
          )
          .then(([customers, combinedParties]) => {
            if (controller.signal.aborted) return;
            setParties((current) => {
              const next = new Map(
                (firstPage ? [] : current).map((row) => [row.id, row]),
              );
              for (const row of [...customers.data, ...combinedParties.data]) {
                next.set(row.id, row);
              }
              return [...next.values()].sort((left, right) =>
                left.display_name.localeCompare(right.display_name),
              );
            });
            setPartyLastPages({
              customer: customers.last_page,
              both: combinedParties.last_page,
            });
          })
          .catch((caught: unknown) => {
            if (controller.signal.aborted) return;
            setPartyLookupError(errorText(caught));
          })
          .finally(() => {
            if (!controller.signal.aborted) setPartyLoading(false);
          });
      },
      searchQuery ? 250 : 0,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [companyId, partyLoadAttempt, partyPages, partyQuery]);

  const hasMoreParties =
    partyPages.customer < partyLastPages.customer ||
    partyPages.both < partyLastPages.both;
  const loadMoreParties = () => {
    setPartyLoading(true);
    setPartyPages((current) => ({
      customer:
        current.customer < partyLastPages.customer
          ? current.customer + 1
          : current.customer,
      both:
        current.both < partyLastPages.both ? current.both + 1 : current.both,
    }));
  };
  const openCustomerPicker = () => {
    setPartyQuery("");
    setParties([]);
    setPartyPages({ customer: 1, both: 1 });
    setPartyLoading(true);
    setPartyLookupError("");
    setActivePartyIndex(-1);
    setCustomerPickerOpen(true);
  };
  const selectCustomer = (selected: Party) => {
    if (selected.id !== partyId) {
      setPartyId(selected.id);
      setAllocations({});
      setInvoices([]);
      setInvoicesLoadedFor("");
    }
    setParty(selected);
    setPartyQuery("");
    setActivePartyIndex(-1);
    setCustomerPickerOpen(false);
  };
  const selectedParty =
    parties.find((row) => row.id === partyId) ??
    (party?.id === partyId ? party : null);
  const customerOptions =
    selectedParty && !parties.some((row) => row.id === selectedParty.id)
      ? [selectedParty, ...parties]
      : parties;
  const selectedPaymentMethod = paymentMethods.find(
    (paymentMethod) => paymentMethod.value === method,
  );
  const methodAccountId =
    selectedPaymentMethod?.deposit_account_id ??
    selectedPaymentMethod?.deposit_account?.id;
  const methodAccount =
    methodAccountId === null || methodAccountId === undefined
      ? undefined
      : accounts.find(
          (account) => String(account.id) === String(methodAccountId),
        );
  const suggestedAccountId =
    methodAccountId !== null && methodAccountId !== undefined
      ? methodAccount
        ? String(methodAccount.id)
        : ""
      : accounts.length === 1
        ? String(accounts[0].id)
        : "";
  const accountId =
    accountSelection?.companyId === companyId &&
    accountSelection.method === method &&
    (accountSelection.accountId === "" ||
      accounts.some(
        (account) => String(account.id) === accountSelection.accountId,
      ))
      ? accountSelection.accountId
      : suggestedAccountId;

  useEffect(() => {
    if (!accounting) return;
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) => source.depositAccounts(companyId, controller.signal))
      .then((nextAccounts) => {
        if (controller.signal.aborted) return;
        setAccountResult({ companyId, accounts: nextAccounts });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setAccountResult({ companyId, accounts: [] });
          setError(errorText(caught));
        }
      });
    return () => controller.abort();
  }, [companyId, accounting]);

  useEffect(() => {
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) => source.paymentMethods(companyId, controller.signal))
      .then((methods) => {
        if (controller.signal.aborted) return;
        setPaymentMethodResult({
          key: paymentMethodRequestKey,
          methods,
          error: "",
        });
        setMethod((current) =>
          methods.some((paymentMethod) => paymentMethod.value === current)
            ? current
            : (methods.find(
                (paymentMethod) => paymentMethod.value === "bank_transfer",
              )?.value ??
              methods[0]?.value ??
              ""),
        );
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setPaymentMethodResult({
            key: paymentMethodRequestKey,
            methods: [],
            error: errorText(caught),
          });
        }
      });
    return () => controller.abort();
  }, [companyId, methodLoadAttempt, paymentMethodRequestKey]);

  useEffect(() => {
    if (!partyId) return;
    void getPartyDataSource()
      .then((source) => source.get(companyId, partyId))
      .then(setParty)
      .catch((caught) => setError(errorText(caught)));
  }, [companyId, partyId]);

  useEffect(() => {
    if (!partyId) return;
    const controller = new AbortController();
    void getPaymentDataSource()
      .then((source) =>
        source.outstanding(
          companyId,
          {
            direction: "receivable",
            party_id: partyId,
            as_of_date: today,
            per_page: "100",
          },
          controller.signal,
        ),
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setInvoices(result.data.map(normalizeOutstandingRow));
        setInvoicesLoadedFor(partyId);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setError(errorText(caught));
        setInvoicesLoadedFor(partyId);
      });
    return () => controller.abort();
  }, [companyId, partyId, today]);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = window.setInterval(
      () => setRetrySeconds((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [retrySeconds]);

  const validAllocations = invoices.flatMap((invoice) => {
    const value = allocations[invoice.id];
    if (!value?.trim()) return [];
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return [];
    if (compareMoney(value, "0") <= 0) return [];
    if (compareMoney(value, invoice.balance) > 0) return [];
    return [value];
  });
  const invalidReceiptAllocations = invoices.some((invoice) => {
    const value = allocations[invoice.id]?.trim();
    return Boolean(
      value &&
      (!/^\d+(?:\.\d{1,2})?$/.test(value) ||
        compareMoney(value, "0") <= 0 ||
        compareMoney(value, invoice.balance) > 0),
    );
  });
  const amountValid =
    /^\d+(?:\.\d{1,2})?$/.test(amount) && compareMoney(amount, "0") > 0;
  const allocated = validAllocations.length
    ? addMoney(...validAllocations)
    : "0.00";
  const unallocated = amountValid ? subtractMoney(amount, allocated) : "0.00";
  const over = amountValid && compareMoney(allocated, amount) > 0;
  const overAmount = over ? subtractMoney(allocated, amount) : "0.00";
  const preselectedInvoice = initialInvoiceId ?? params.get("invoice_id");
  useEffect(() => {
    if (!preselectedInvoice || !amount) return;
    const timer = window.setTimeout(() => {
      setAllocations((current) => ({
        ...current,
        [preselectedInvoice]: amount,
      }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [preselectedInvoice, amount]);

  useEffect(() => {
    if (!confirm) return;
    confirmReturnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    confirmCancelRef.current?.focus();
    return () => {
      if (confirmReturnFocusRef.current?.isConnected) {
        confirmReturnFocusRef.current.focus();
      }
    };
  }, [confirm]);

  const handleConfirmKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !confirmDialogRef.current) return;
    const controls = Array.from(
      confirmDialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    const nextErrors: Record<string, string> = {};
    if (!partyId) nextErrors.party_id = "Select a customer.";
    if (!yearId)
      nextErrors.financial_year_id = "Select an open financial year.";
    if (!accounting)
      nextErrors.account_id =
        "You need accounting access to choose the deposit account.";
    const selectedAccount = accounts.find(
      (account) => String(account.id) === accountId,
    );
    const numericAccountId = Number(selectedAccount?.id);
    if (
      !selectedAccount ||
      !Number.isSafeInteger(numericAccountId) ||
      numericAccountId <= 0
    )
      nextErrors.account_id = "Select a valid deposit account.";
    if (!paymentMethods.some((paymentMethod) => paymentMethod.value === method))
      nextErrors.payment_method = "Select an active payment method.";
    if (method !== "cash" && !reference.trim())
      nextErrors.reference = "Reference is required for this payment method.";
    if (!amountValid)
      nextErrors.amount = "Enter a valid amount greater than zero.";
    if (invalidReceiptAllocations)
      nextErrors.allocations =
        "Each invoice allocation must be positive and within its outstanding balance.";
    if (over)
      nextErrors.allocations = `Allocated amount exceeds the payment by ${formatIndianRupees(overAmount)}.`;
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      summaryRef.current?.focus();
      return;
    }
    setConfirm(true);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setConflict("");
    const body = {
      financial_year_id: yearId,
      payment_date: receiptDate,
      party_id: partyId,
      account_id: Number(accountId),
      payment_method: method,
      reference: reference.trim(),
      amount,
      allocations: Object.entries(allocations).flatMap(
        ([document_id, allocationAmount]) =>
          allocationAmount.trim() && compareMoney(allocationAmount, "0") > 0
            ? [{ document_id, amount: allocationAmount }]
            : [],
      ),
    };
    const serialized = JSON.stringify(body);
    const key =
      attemptKey && attemptBody === serialized
        ? attemptKey
        : newIdempotencyKey();
    setAttemptKey(key);
    setAttemptBody(serialized);
    try {
      const { payment, refreshError } = await createReceiptAndRefreshInvoices(
        companyId,
        body,
        key,
      );
      if (refreshError) {
        setError(
          `Payment saved, but invoice details could not be refreshed: ${invoiceRefreshErrorText(refreshError)}`,
        );
        return;
      }
      if (onComplete) onComplete();
      else navigate(`/money/receipts/${encodeURIComponent(payment.id)}`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) setConflict(getApiErrorMessage(caught));
        if (caught.status === 422)
          setFieldErrors(
            Object.fromEntries(
              Object.entries(caught.errors).map(([field, messages]) => [
                field,
                messages.join(" "),
              ]),
            ),
          );
        if (caught.status === 429)
          setRetrySeconds(caught.retryAfterSeconds ?? 30);
        setError(caught.status === 422 ? "" : getApiErrorMessage(caught));
      } else setError(errorText(caught));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  const outstandingTotal = invoices.length
    ? addMoney(...invoices.map((invoice) => invoice.balance))
    : "0.00";
  const invoicesReady = Boolean(partyId) && invoicesLoadedFor === partyId;
  const overdueCount = invoices.filter(
    (invoice) =>
      Boolean(invoice.dueDate) &&
      invoice.dueDate < today &&
      compareMoney(invoice.balance, "0") > 0,
  ).length;
  const fieldErrorKeys = Object.keys(fieldErrors);
  const sectionErrorCount = (keys: string[]) =>
    fieldErrorKeys.filter((key) => keys.includes(key)).length;
  const customerErrorCount = sectionErrorCount(["party_id"]);
  const paymentErrorCount = sectionErrorCount([
    "payment_date",
    "financial_year_id",
    "account_id",
    "payment_method",
    "reference",
    "amount",
  ]);
  const allocationErrorCount = sectionErrorCount(["allocations"]);
  const paymentComplete =
    amountValid &&
    Boolean(method) &&
    Boolean(yearId) &&
    Boolean(accountId) &&
    (method === "cash" || reference.trim() !== "");
  const receiptSteps = [
    {
      id: "receipt-party_id",
      label: "Received from",
      done: Boolean(partyId),
      errors: customerErrorCount,
    },
    {
      id: "receipt-section-payment",
      label: "Payment",
      done: paymentComplete,
      errors: paymentErrorCount,
    },
    {
      id: "receipt-allocations",
      label: "Allocation",
      done: amountValid && !over,
      errors: allocationErrorCount,
    },
  ];
  const readiness: { tone: string; text: string } =
    fieldErrorKeys.length > 0
      ? { tone: "error", text: "Fix highlighted fields" }
      : over
        ? { tone: "error", text: "Over-allocated" }
        : !partyId
          ? { tone: "idle", text: "Choose a customer" }
          : !amountValid
            ? { tone: "idle", text: "Enter the amount" }
            : { tone: "ready", text: "Ready to post" };
  const scrollToSection = (sectionId: string) => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.document.getElementById(sectionId)?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };
  const chosenAccount = accounts.find(
    (account) => String(account.id) === accountId,
  );
  const hueStyle = (name: string) =>
    ({ "--h": nameHue(name) }) as CSSProperties;

  return (
    <section className="receipt-page" aria-label="Payment allocation">
      {!embedded ? <MockModeBanner /> : null}
      {!embedded ? (
        <header className="page-header">
          <div>
            <nav className="receipt-breadcrumb" aria-label="Breadcrumb">
              <Link to="/money/receipts">Record Payment</Link>
            </nav>
            {!shellPageHeader ? (
              <>
                <h1>Record Payment</h1>
                <p className="receipt-subtitle">
                  Add a payment and choose which invoices it covers.
                </p>
              </>
            ) : null}
          </div>
          <span className={`rc-state-pill is-${readiness.tone}`}>
            <span className="rc-state-dot" aria-hidden="true" />
            {readiness.text}
          </span>
        </header>
      ) : null}
      {!embedded ? (
        <nav className="rc-steps" aria-label="Receipt steps">
          {receiptSteps.map((step, index) => (
            <button
              key={step.id}
              type="button"
              className={`rc-step-item${step.done ? " is-done" : ""}`}
              onClick={() => scrollToSection(step.id)}
            >
              <span className="rc-step-index" aria-hidden="true">
                {step.done ? "✓" : index + 1}
              </span>
              {step.label}
              {step.errors > 0 ? (
                <span className="rc-step-error">
                  {step.errors}
                  <span className="sr-only"> fields need attention</span>
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      ) : null}
      {error ? (
        <div
          className="receipt-error-summary finance-form-error"
          role="alert"
          ref={summaryRef}
        >
          <p>{error}</p>
        </div>
      ) : null}
      {Object.keys(fieldErrors).length ? (
        <div
          className="receipt-error-summary finance-form-error"
          role="alert"
          tabIndex={-1}
          ref={summaryRef}
        >
          <h2>Check payment details before saving</h2>
          <ul>
            {Object.entries(fieldErrors).map(([field, message]) => (
              <li key={field}>
                <a href={`#receipt-${field}`}>{message}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form className="receipt-form finance-form" onSubmit={submit} noValidate>
        <div className="receipt-workspace-grid">
          <section
            className="receipt-card rc-card"
            aria-labelledby="receipt-details-title"
          >
            <div className="receipt-section-heading rc-head">
              <span className="rc-step" aria-hidden="true">
                1
              </span>
              <div className="rc-head-text">
                <h2 id="receipt-details-title">Payment Details</h2>
                <p>Who paid, how much, and how the payment was received.</p>
              </div>
              {customerErrorCount + paymentErrorCount > 0 ? (
                <span className="rc-badge-error">
                  {customerErrorCount + paymentErrorCount} to fix
                </span>
              ) : null}
            </div>

            <div className="rc-group">
              <p className="rc-group-title">Customer details</p>
              <div
                className="receipt-field rc-party-field"
                id="receipt-party_id"
              >
                <label htmlFor="receipt-party-search">
                  Customer{" "}
                  <span className="required-mark" aria-hidden="true">
                    *
                  </span>
                </label>
                <div
                  className="receipt-customer-picker"
                  ref={customerPickerRef}
                  onBlur={(event) => {
                    const nextTarget = event.relatedTarget;
                    if (
                      nextTarget instanceof Node &&
                      event.currentTarget.contains(nextTarget)
                    ) {
                      return;
                    }
                    setCustomerPickerOpen(false);
                    setActivePartyIndex(-1);
                  }}
                >
                  <div className="receipt-customer-picker-control">
                    <input
                      id="receipt-party-search"
                      aria-invalid={Boolean(fieldErrors.party_id)}
                      ref={customerSearchRef}
                      type="search"
                      role="combobox"
                      aria-autocomplete="list"
                      aria-haspopup="listbox"
                      aria-expanded={customerPickerOpen}
                      aria-controls={
                        customerPickerOpen
                          ? "receipt-customer-options"
                          : undefined
                      }
                      aria-activedescendant={
                        customerPickerOpen && customerOptions[activePartyIndex]
                          ? `receipt-customer-option-${activePartyIndex}`
                          : undefined
                      }
                      aria-busy={partyLoading}
                      value={
                        customerPickerOpen
                          ? partyQuery
                          : (selectedParty?.display_name ?? "")
                      }
                      autoComplete="off"
                      onFocus={() => {
                        if (!customerPickerOpen) openCustomerPicker();
                      }}
                      onChange={(event) => {
                        setPartyId("");
                        setParty(null);
                        setAllocations({});
                        setInvoices([]);
                        setInvoicesLoadedFor("");
                        setParties([]);
                        setPartyLoading(true);
                        setPartyLookupError("");
                        setPartyPages({ customer: 1, both: 1 });
                        setPartyQuery(event.target.value);
                        setCustomerPickerOpen(true);
                        setActivePartyIndex(-1);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          if (!customerPickerOpen) {
                            openCustomerPicker();
                            return;
                          }
                          setActivePartyIndex((current) =>
                            Math.min(current + 1, customerOptions.length - 1),
                          );
                        } else if (event.key === "ArrowUp") {
                          event.preventDefault();
                          if (!customerPickerOpen) {
                            openCustomerPicker();
                          } else {
                            setActivePartyIndex((current) =>
                              current <= 0
                                ? customerOptions.length - 1
                                : current - 1,
                            );
                          }
                        } else if (
                          event.key === "Enter" &&
                          customerPickerOpen
                        ) {
                          event.preventDefault();
                          const active = customerOptions[activePartyIndex];
                          if (active) selectCustomer(active);
                        } else if (
                          event.key === "Escape" &&
                          customerPickerOpen
                        ) {
                          event.preventDefault();
                          setCustomerPickerOpen(false);
                          setActivePartyIndex(-1);
                        }
                      }}
                      placeholder="Select or search customer"
                    />
                    <button
                      type="button"
                      className="receipt-customer-picker-toggle"
                      aria-label={
                        customerPickerOpen
                          ? "Hide customer options"
                          : "Show customer options"
                      }
                      aria-expanded={customerPickerOpen}
                      onClick={() => {
                        if (customerPickerOpen) {
                          setCustomerPickerOpen(false);
                          setActivePartyIndex(-1);
                        } else {
                          customerSearchRef.current?.focus();
                        }
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        focusable="false"
                      >
                        <path d="m3.5 6 4.5 4 4.5-4" />
                      </svg>
                    </button>
                  </div>
                  {customerPickerOpen ? (
                    <div className="receipt-customer-picker-menu">
                      <ul
                        id="receipt-customer-options"
                        role="listbox"
                        aria-label="Customers"
                      >
                        {customerOptions.map((row, index) => (
                          <li
                            id={`receipt-customer-option-${index}`}
                            key={row.id}
                            role="option"
                            aria-label={row.display_name}
                            aria-selected={row.id === partyId}
                            className={
                              index === activePartyIndex
                                ? "is-active"
                                : undefined
                            }
                            onMouseDown={(event) => event.preventDefault()}
                            onMouseEnter={() => setActivePartyIndex(index)}
                            onClick={() => selectCustomer(row)}
                          >
                            <span
                              className="rc-opt-avatar"
                              aria-hidden="true"
                              style={hueStyle(row.display_name)}
                            >
                              {initials(row.display_name)}
                            </span>
                            <span className="rc-opt-main">
                              <strong>{row.display_name}</strong>
                              <small>
                                {[row.gstin, row.state_code]
                                  .filter(Boolean)
                                  .join(" · ") || "No GSTIN on file"}
                              </small>
                            </span>
                            {row.id === partyId ? (
                              <span className="rc-opt-check" aria-hidden="true">
                                ✓
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                      {partyLoading ? (
                        <small role="status">Loading customers…</small>
                      ) : null}
                      {partyQuery.trim().length === 1 ? (
                        <small role="status">
                          Enter one more character to search all customers.
                        </small>
                      ) : null}
                      {partyLookupError ? (
                        <div className="finance-form-error" role="alert">
                          <p>{partyLookupError}</p>
                          <button
                            type="button"
                            className="ghost-button"
                            onClick={() =>
                              setPartyLoadAttempt((attempt) => attempt + 1)
                            }
                          >
                            Retry loading customers
                          </button>
                        </div>
                      ) : null}
                      {!partyLoading &&
                      !partyLookupError &&
                      customerOptions.length === 0 ? (
                        <small role="status">No customers found.</small>
                      ) : null}
                      {hasMoreParties && !partyLookupError ? (
                        <button
                          type="button"
                          className="ghost-button"
                          disabled={partyLoading}
                          onClick={loadMoreParties}
                        >
                          Load more customers
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {party ? (
                  <div className="rc-party-card">
                    <span
                      className="rc-party-avatar"
                      aria-hidden="true"
                      style={hueStyle(party.display_name)}
                    >
                      {initials(party.display_name)}
                    </span>
                    <div className="rc-party-main">
                      <strong>{party.display_name}</strong>
                      <dl className="receipt-party-meta">
                        <div>
                          <dt>GSTIN</dt>
                          <dd className="receipt-monospace">
                            {party.gstin ?? "—"}
                          </dd>
                        </div>
                        <div>
                          <dt>State</dt>
                          <dd>{party.state_code ?? "—"}</dd>
                        </div>
                      </dl>
                    </div>
                    <div className="rc-party-due">
                      <span>Outstanding</span>
                      <strong>
                        {invoicesReady
                          ? formatIndianRupees(outstandingTotal)
                          : "—"}
                      </strong>
                      <small>
                        {!invoicesReady
                          ? "Loading invoices…"
                          : invoices.length === 0
                            ? "No open invoices"
                            : `${invoices.length} open invoice${invoices.length === 1 ? "" : "s"}${overdueCount > 0 ? ` · ${overdueCount} overdue` : ""}`}
                      </small>
                    </div>
                  </div>
                ) : (
                  <small className="rc-hint">
                    Choose a customer to see what they owe.
                  </small>
                )}
              </div>
            </div>

            <div className="rc-group" id="receipt-section-payment">
              <p className="rc-group-title">Payment details</p>
              <div className="rc-gridwrap">
                <div className="rc-grid rc-grid-3">
                  <div className="receipt-field receipt-amount-field rc-amount rc-span-all">
                    <label htmlFor="receipt-amount">
                      Amount (₹){" "}
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <span className="rc-amount-wrap">
                      <span className="rc-amount-mark" aria-hidden="true">
                        ₹
                      </span>
                      <input
                        id="receipt-amount"
                        aria-invalid={Boolean(fieldErrors.amount)}
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                      />
                    </span>
                    <small>Enter the total received from the customer.</small>
                  </div>
                  <label className="receipt-field">
                    <span>
                      Payment Date{" "}
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                    </span>
                    <input
                      id="receipt-payment_date"
                      aria-invalid={Boolean(fieldErrors.payment_date)}
                      type="date"
                      value={receiptDate}
                      onChange={(event) => setReceiptDate(event.target.value)}
                    />
                  </label>
                  <div className="receipt-field">
                    <label htmlFor="receipt-payment_method">
                      Payment Method{" "}
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <select
                      id="receipt-payment_method"
                      aria-invalid={Boolean(fieldErrors.payment_method)}
                      aria-describedby={
                        fieldErrors.payment_method
                          ? "receipt-payment_method-error"
                          : undefined
                      }
                      value={method}
                      disabled={methodLoading || Boolean(methodError)}
                      onChange={(event) => {
                        const value = event.target.value;
                        setMethod(value);
                        setAccountSelection(null);
                        setFieldErrors((current) => {
                          const next = { ...current };
                          delete next.payment_method;
                          if (value === "cash") delete next.reference;
                          return next;
                        });
                      }}
                    >
                      <option value="">
                        {methodLoading
                          ? "Loading payment methods…"
                          : "Select a payment method"}
                      </option>
                      {paymentMethods.map((paymentMethod) => (
                        <option
                          key={paymentMethod.value}
                          value={paymentMethod.value}
                        >
                          {paymentMethodLabel(paymentMethod)}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.payment_method ? (
                      <small
                        className="receipt-field-error"
                        id="receipt-payment_method-error"
                      >
                        {fieldErrors.payment_method}
                      </small>
                    ) : null}
                    {methodError ? (
                      <div role="alert">
                        <small className="receipt-field-error">
                          Payment methods could not be loaded: {methodError}
                        </small>
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() =>
                            setMethodLoadAttempt((attempt) => attempt + 1)
                          }
                        >
                          Retry payment methods
                        </button>
                      </div>
                    ) : null}
                    {!methodLoading &&
                    !methodError &&
                    paymentMethods.length === 0 ? (
                      <small role="status">
                        No active payment methods are available.
                      </small>
                    ) : null}
                  </div>
                  <label className="receipt-field">
                    <span>
                      Deposit Account{" "}
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                    </span>
                    <select
                      id="receipt-account_id"
                      aria-invalid={Boolean(fieldErrors.account_id)}
                      value={accountId}
                      onChange={(event) =>
                        setAccountSelection({
                          companyId,
                          method,
                          accountId: event.target.value,
                        })
                      }
                      disabled={!accounting}
                    >
                      <option value="">Select deposit account</option>
                      {accounts.map((account) => (
                        <option key={account.id} value={String(account.id)}>
                          {account.code
                            ? `${account.name} (${account.code})`
                            : account.name}
                        </option>
                      ))}
                    </select>
                    {!accounting ? (
                      <small>
                        You need accounting access to choose the deposit account
                      </small>
                    ) : methodAccountId !== null &&
                      methodAccountId !== undefined &&
                      methodAccount ? (
                      <small>
                        Suggested by the selected payment method. You can change
                        it.
                      </small>
                    ) : methodAccountId !== null &&
                      methodAccountId !== undefined ? (
                      <small role="alert">
                        The payment method&apos;s default account is not an
                        active payment account. Choose another account or update
                        the method configuration.
                      </small>
                    ) : accounts.length > 1 && !methodLoading ? (
                      <small>
                        No default account is configured for this payment
                        method. Choose an account.
                      </small>
                    ) : null}
                  </label>
                  <label className="receipt-field rc-span-2">
                    <span>
                      Reference{" "}
                      {method !== "cash" ? (
                        <span className="required-mark" aria-hidden="true">
                          *
                        </span>
                      ) : null}
                    </span>
                    <input
                      id="receipt-reference"
                      aria-invalid={Boolean(fieldErrors.reference)}
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      required={method !== "cash"}
                      placeholder={
                        method === "cash"
                          ? "Optional for cash"
                          : "Transaction, UTR or cheque number"
                      }
                    />
                  </label>
                  <label className="receipt-field">
                    <span>
                      Financial Year{" "}
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                    </span>
                    <select
                      id="receipt-financial_year_id"
                      aria-invalid={Boolean(fieldErrors.financial_year_id)}
                      value={yearId}
                      onChange={(event) => setYearId(event.target.value)}
                    >
                      <option value="">Select open financial year</option>
                      {years.map((year) => (
                        <option key={year.id} value={year.id}>
                          {year.name}
                        </option>
                      ))}
                    </select>
                    {years.length === 0 ? (
                      <small>No open financial year.</small>
                    ) : null}
                  </label>
                </div>
              </div>
            </div>
          </section>

          <section
            id="receipt-allocations"
            className="receipt-card receipt-outstanding"
            aria-labelledby="receipt-invoices-title"
          >
            <div className="receipt-section-heading rc-head">
              <span className="rc-step" aria-hidden="true">
                2
              </span>
              <div className="rc-head-text">
                <h2 id="receipt-invoices-title">Outstanding Invoices</h2>
                <p>
                  {invoicesReady && invoices.length > 0
                    ? `${invoices.length} open · ${formatIndianRupees(outstandingTotal)} outstanding${validAllocations.length > 0 ? ` · ${validAllocations.length} allocated` : ""}`
                    : "Match this receipt to the invoices it settles."}
                </p>
              </div>
              {allocationErrorCount > 0 ? (
                <span className="rc-badge-error">
                  {allocationErrorCount} to fix
                </span>
              ) : null}
              <div className="receipt-allocation-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!amountValid || !partyId}
                  onClick={() => {
                    const result = allocateOldestFirst(amount, invoices);
                    setAllocations(
                      Object.fromEntries(
                        result.allocations.map((row) => [
                          row.invoiceId,
                          row.amount,
                        ]),
                      ),
                    );
                  }}
                >
                  Allocate Oldest First
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setAllocations({})}
                >
                  Clear Allocations
                </button>
              </div>
            </div>
            {partyId && !invoicesReady ? (
              <div
                className="rc-loading"
                aria-busy="true"
                aria-label="Loading invoices"
              >
                <span className="receipt-skeleton receipt-skeleton-row" />
                <span className="receipt-skeleton receipt-skeleton-row" />
                <span className="receipt-skeleton receipt-skeleton-row" />
              </div>
            ) : invoices.length === 0 ? (
              <div className="receipt-state-panel rc-empty finance-empty-state">
                <span className="rc-empty-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false">
                    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4" />
                  </svg>
                </span>
                <h3>No data found</h3>
                <p>
                  {partyId
                    ? "Nothing is outstanding for this customer."
                    : "Select a customer to review outstanding invoices."}
                </p>
              </div>
            ) : (
              <div className="receipt-table-scroll finance-table-scroll">
                <table className="receipt-table rc-table finance-table">
                  <thead>
                    <tr>
                      <th>Invoice Number</th>
                      <th>Date</th>
                      <th>Due Date</th>
                      <th className="receipt-numeric">Total</th>
                      <th className="receipt-numeric">Balance</th>
                      <th>Allocate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => {
                      const value = allocations[invoice.id] ?? "";
                      const rowError = value
                        ? !/^\d+(?:\.\d{1,2})?$/.test(value) ||
                          compareMoney(value, "0") <= 0
                          ? "Enter a positive amount."
                          : compareMoney(value, invoice.balance) > 0
                            ? `Cannot exceed balance of ${formatIndianRupees(invoice.balance)}`
                            : ""
                        : "";
                      const rowState =
                        !value || rowError
                          ? null
                          : compareMoney(value, invoice.balance) === 0
                            ? "full"
                            : "partial";
                      const rowOverdue =
                        Boolean(invoice.dueDate) &&
                        invoice.dueDate < today &&
                        compareMoney(invoice.balance, "0") > 0;
                      return (
                        <tr
                          key={invoice.id}
                          className={
                            rowError
                              ? "has-error"
                              : value
                                ? "is-allocated"
                                : undefined
                          }
                        >
                          <td
                            className="receipt-monospace rc-number-cell"
                            data-label="Invoice"
                          >
                            <Link
                              to={`/invoices/${encodeURIComponent(invoice.id)}`}
                            >
                              {invoice.number}
                            </Link>
                            {rowState ? (
                              <span className={`rc-row-state is-${rowState}`}>
                                {rowState === "full"
                                  ? "Settles invoice"
                                  : "Part payment"}
                              </span>
                            ) : null}
                          </td>
                          <td data-label="Date">
                            {formatFinanceTableDate(invoice.invoiceDate)}
                          </td>
                          <td data-label="Due Date">
                            {formatFinanceTableDate(invoice.dueDate)}
                            {rowOverdue ? (
                              <span className="rc-overdue">Overdue</span>
                            ) : null}
                          </td>
                          <td className="receipt-numeric" data-label="Total">
                            {formatIndianRupees(invoice.total)}
                          </td>
                          <td className="receipt-numeric" data-label="Balance">
                            {formatIndianRupees(invoice.balance)}
                          </td>
                          <td className="rc-alloc-cell" data-label="Allocate">
                            <label
                              className="sr-only"
                              htmlFor={`receipt-allocation-${invoice.id}`}
                            >
                              Allocate to {invoice.number}
                            </label>
                            <span className="rc-affix">
                              <span
                                className="rc-affix-mark"
                                aria-hidden="true"
                              >
                                ₹
                              </span>
                              <input
                                id={`receipt-allocation-${invoice.id}`}
                                className="receipt-allocation-input"
                                inputMode="decimal"
                                placeholder="0.00"
                                value={value}
                                onChange={(event) =>
                                  setAllocations((current) => ({
                                    ...current,
                                    [invoice.id]: event.target.value,
                                  }))
                                }
                              />
                            </span>
                            {rowError ? (
                              <small className="receipt-field-error">
                                {rowError}
                              </small>
                            ) : null}
                            <span className="rc-alloc-tools">
                              <button
                                type="button"
                                className="receipt-fill-balance"
                                onClick={() =>
                                  setAllocations((current) => ({
                                    ...current,
                                    [invoice.id]: invoice.balance,
                                  }))
                                }
                              >
                                Fill Balance
                              </button>
                            </span>
                            {rowState === "partial" ? (
                              <small className="rc-remaining">
                                Remaining{" "}
                                {formatIndianRupees(
                                  subtractMoney(invoice.balance, value),
                                )}
                              </small>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <div className="receipt-dock">
          <aside
            className={`receipt-summary-bar${over ? " is-over" : !amountValid ? "" : compareMoney(unallocated, "0") === 0 ? " is-exact" : " is-advance"}`}
            aria-label="Payment summary"
          >
            <div className="receipt-summary-value">
              <span>Received</span>
              <strong>{amountValid ? formatIndianRupees(amount) : "—"}</strong>
            </div>
            <div className="receipt-summary-value">
              <span>Allocated</span>
              <strong>{formatIndianRupees(allocated)}</strong>
            </div>
            <div className="receipt-summary-value">
              <span>Unallocated</span>
              <strong>{formatIndianRupees(unallocated)}</strong>
            </div>
            {!over && amountValid && compareMoney(unallocated, "0") === 0 ? (
              <p className="receipt-summary-message" role="status">
                ✓ Fully allocated.
              </p>
            ) : !over && amountValid ? (
              <p className="receipt-summary-message" role="status">
                i <strong>Advance.</strong> This amount will be held as an
                advance on the customer&apos;s account.
              </p>
            ) : over ? (
              <p className="receipt-summary-message" role="alert">
                Allocated amount exceeds the payment by{" "}
                {formatIndianRupees(overAmount)}.
              </p>
            ) : null}
            <AllocationMeter
              allocated={allocated}
              total={amountValid ? amount : "0"}
            />
          </aside>
          <footer className="receipt-action-bar">
            <div>
              {onCancel ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={onCancel}
                >
                  Cancel
                </button>
              ) : (
                <Link className="secondary-button" to="/money/receipts">
                  Cancel
                </Link>
              )}
            </div>
            <button
              type="submit"
              className="primary-button"
              disabled={
                !manage ||
                !accounting ||
                busy ||
                over ||
                methodLoading ||
                Boolean(methodError) ||
                !paymentMethods.some(
                  (paymentMethod) => paymentMethod.value === method,
                )
              }
            >
              Save Payment
            </button>
          </footer>
        </div>
      </form>
      {confirm ? (
        <div className="receipt-dialog-backdrop">
          <div
            ref={confirmDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-confirm-title"
            className="receipt-result rc-confirm"
            onKeyDown={handleConfirmKeyDown}
          >
            <h2 id="receipt-confirm-title">Confirm Payment</h2>
            <p>
              After saving, this payment cannot be changed or deleted. Invoice
              balances will update.
            </p>
            <dl className="rc-confirm-list">
              <div>
                <dt>Received from</dt>
                <dd>
                  {party?.display_name ?? selectedParty?.display_name ?? "—"}
                </dd>
              </div>
              <div>
                <dt>Payment Date</dt>
                <dd>{displayDate(receiptDate)}</dd>
              </div>
              <div>
                <dt>Method</dt>
                <dd className="rc-confirm-method">
                  {method ? <MethodIcon method={method} /> : null}
                  {selectedPaymentMethod
                    ? paymentMethodLabel(selectedPaymentMethod)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Deposit Account</dt>
                <dd>{chosenAccount?.name ?? "—"}</dd>
              </div>
              {reference.trim() ? (
                <div>
                  <dt>Reference</dt>
                  <dd className="receipt-monospace">{reference.trim()}</dd>
                </div>
              ) : null}
              <div>
                <dt>Paid toward invoices</dt>
                <dd>
                  {formatIndianRupees(allocated)}
                  {validAllocations.length > 0
                    ? ` · ${validAllocations.length} invoice${validAllocations.length === 1 ? "" : "s"}`
                    : ""}
                </dd>
              </div>
              {compareMoney(unallocated, "0") > 0 ? (
                <div>
                  <dt>Remaining credit</dt>
                  <dd>{formatIndianRupees(unallocated)}</dd>
                </div>
              ) : null}
              <div className="rc-confirm-total">
                <dt>Amount received</dt>
                <dd>{amountValid ? formatIndianRupees(amount) : "—"}</dd>
              </div>
            </dl>
            {conflict ? (
              <p role="alert">
                {conflict}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAttemptKey("");
                    setConflict("");
                  }}
                >
                  Start a new save
                </button>
              </p>
            ) : null}
            {retrySeconds > 0 ? (
              <p>Retry available in {retrySeconds}s</p>
            ) : null}
            <div className="receipt-allocation-actions">
              <button
                ref={confirmCancelRef}
                type="button"
                className="ghost-button"
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy || retrySeconds > 0}
                onClick={() => void save()}
              >
                Save Payment
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
