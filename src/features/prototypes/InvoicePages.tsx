import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { compareMoney, formatIndianRupees } from "../../shared/lib/money";
import {
  sampleCustomers,
  sampleInvoices,
  SAMPLE_SUPPLIER_STATE,
  type SampleInvoice,
} from "./invoiceFixtures";
import {
  calculateInvoiceLine,
  calculateInvoiceSummary,
  SAMPLE_TAX_RATES,
  type InvoiceDraft,
  type InvoiceLineDraft,
  type InvoiceStatus,
  validateInvoiceDraft,
} from "./invoiceModel";
import { DashboardPreviewContext } from "../shell/DashboardPreviewContext";
import "./invoice.css";

type SortKey =
  | "number"
  | "customer"
  | "invoiceDate"
  | "dueDate"
  | "amount"
  | "balance"
  | "status";

type SortOrder = "ascending" | "descending";
type Density = "comfortable" | "compact";

const today = new Date().toISOString().slice(0, 10);
const statusLabels: Record<InvoiceStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  cancelled: "Cancelled",
};

function customerFor(invoice: SampleInvoice) {
  return sampleCustomers.find(
    (customer) => customer.id === invoice.customerId,
  )!;
}

function formatSampleDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function daysOverdue(dueDate: string): number {
  const todayTime = Date.parse(`${today}T00:00:00Z`);
  const dueTime = Date.parse(`${dueDate}T00:00:00Z`);
  return Math.max(0, Math.floor((todayTime - dueTime) / 86_400_000));
}

function isOverdue(invoice: SampleInvoice): boolean {
  return (
    invoice.status === "issued" &&
    compareMoney(invoice.balance, "0") > 0 &&
    invoice.dueDate < today
  );
}

function StatusChip({ status }: { status: InvoiceStatus }) {
  const icon = status === "issued" ? "✓" : status === "cancelled" ? "×" : "○";
  return (
    <span className={`status-chip invoice-status ${status}`}>
      <span aria-hidden="true">{icon}</span>
      {statusLabels[status]}
    </span>
  );
}

function LoadingInvoices() {
  return (
    <div className="invoice-table-scroll">
      <table className="invoice-table" aria-label="Loading invoices">
        <thead>
          <tr>
            {[
              "Number",
              "Customer",
              "Date",
              "Due date",
              "Amount",
              "Balance",
              "Status",
              "Actions",
            ].map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody aria-busy="true">
          {Array.from({ length: 7 }, (_, index) => (
            <tr key={index} className="invoice-skeleton-row">
              <td colSpan={8}>
                <span className="loading-skeleton" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sr-only" role="status">
        Loading sample invoices.
      </p>
    </div>
  );
}

export function InvoiceListPage() {
  const preview = useContext(DashboardPreviewContext);
  const state = preview?.state ?? "ready";
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | "all">(
    "all",
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [density, setDensity] = useState<Density>("comfortable");
  const [sortKey, setSortKey] = useState<SortKey>("invoiceDate");
  const [sortOrder, setSortOrder] = useState<SortOrder>("descending");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [rowMessage, setRowMessage] = useState("");

  const baseRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return sampleInvoices.filter((invoice) => {
      const customer = customerFor(invoice);
      return (
        (!needle ||
          invoice.number.toLocaleLowerCase().includes(needle) ||
          customer.name.toLocaleLowerCase().includes(needle) ||
          customer.gstin.toLocaleLowerCase().includes(needle)) &&
        (!startDate || invoice.invoiceDate >= startDate) &&
        (!endDate || invoice.invoiceDate <= endDate) &&
        (customerFilter === "all" || invoice.customerId === customerFilter)
      );
    });
  }, [customerFilter, endDate, query, startDate]);

  const counts = useMemo(
    () => ({
      all: baseRows.length,
      draft: baseRows.filter((invoice) => invoice.status === "draft").length,
      issued: baseRows.filter((invoice) => invoice.status === "issued").length,
      cancelled: baseRows.filter((invoice) => invoice.status === "cancelled")
        .length,
    }),
    [baseRows],
  );
  const displayedCounts =
    state === "empty" ? { all: 0, draft: 0, issued: 0, cancelled: 0 } : counts;

  const filteredRows = useMemo(() => {
    const rows = baseRows.filter(
      (invoice) => statusFilter === "all" || invoice.status === statusFilter,
    );
    const sorted = [...rows].sort((left, right) => {
      let comparison: number;
      if (sortKey === "amount" || sortKey === "balance") {
        comparison = compareMoney(left[sortKey], right[sortKey]);
      } else if (sortKey === "customer") {
        comparison = customerFor(left).name.localeCompare(
          customerFor(right).name,
        );
      } else {
        comparison = String(left[sortKey]).localeCompare(
          String(right[sortKey]),
        );
      }
      return sortOrder === "ascending" ? comparison : -comparison;
    });
    return sorted;
  }, [baseRows, sortKey, sortOrder, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstItem =
    filteredRows.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastItem = Math.min(currentPage * pageSize, filteredRows.length);
  const pageRows = filteredRows.slice(firstItem - 1, lastItem);

  const changeSort = (key: SortKey) => {
    setPage(1);
    if (sortKey === key) {
      setSortOrder((current) =>
        current === "ascending" ? "descending" : "ascending",
      );
    } else {
      setSortKey(key);
      setSortOrder(
        key === "number" || key === "customer" ? "ascending" : "descending",
      );
    }
  };

  const sortButton = (key: SortKey, label: string) => (
    <button
      type="button"
      className="invoice-sort-button"
      onClick={() => changeSort(key)}
      aria-label={`Sort by ${label}`}
    >
      {label}
      {sortKey === key ? (
        <span aria-hidden="true">
          {sortOrder === "ascending" ? " ↑" : " ↓"}
        </span>
      ) : null}
    </button>
  );

  const setPreviewState = (next: "ready" | "loading" | "empty" | "error") =>
    preview?.setState(next);

  return (
    <section className="page-content invoice-list-page" aria-label="Invoices">
      <div className="invoice-toolbar" aria-label="Invoice filters">
        <label className="invoice-search">
          <span>Search invoices</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Number, customer, or GSTIN"
          />
        </label>
        <fieldset className="invoice-status-filter">
          <legend>Status</legend>
          {(
            [
              ["all", "All"],
              ["draft", "Draft"],
              ["issued", "Issued"],
              ["cancelled", "Cancelled"],
            ] as const
          ).map(([status, label]) => (
            <button
              type="button"
              key={status}
              aria-pressed={statusFilter === status}
              onClick={() => {
                setStatusFilter(status);
                setPage(1);
              }}
            >
              {label} <span>{displayedCounts[status]}</span>
            </button>
          ))}
        </fieldset>
        <label>
          <span>From date</span>
          <input
            aria-label="From date"
            type="date"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          <span>To date</span>
          <input
            aria-label="To date"
            type="date"
            value={endDate}
            onChange={(event) => {
              setEndDate(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          <span>Customer</span>
          <select
            aria-label="Filter by customer"
            value={customerFilter}
            onChange={(event) => {
              setCustomerFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All customers</option>
            {sampleCustomers.map((customer) => (
              <option value={customer.id} key={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>
        <div className="invoice-density" role="group" aria-label="Row density">
          <span>Rows</span>
          {(["comfortable", "compact"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={density === value}
              onClick={() => setDensity(value)}
            >
              {value === "comfortable" ? "Comfortable" : "Compact"}
            </button>
          ))}
        </div>
      </div>

      <div className="invoice-list-meta">
        <p aria-live="polite">
          {displayedCounts.all} sample invoice
          {displayedCounts.all === 1 ? "" : "s"}
        </p>
        <span>Sample records only</span>
      </div>

      {state === "loading" ? (
        <LoadingInvoices />
      ) : state === "error" ? (
        <div className="invoice-state-panel" role="alert">
          <h2>Invoice list unavailable</h2>
          <p>Sample invoice records could not be loaded.</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setPreviewState("ready")}
          >
            Retry
          </button>
        </div>
      ) : state === "empty" || filteredRows.length === 0 ? (
        <div className="invoice-state-panel">
          <span className="invoice-empty-mark" aria-hidden="true">
            □
          </span>
          <h2>
            {state === "empty" ? "No invoices yet" : "No matching invoices"}
          </h2>
          <p>
            {state === "empty"
              ? "Create a sample invoice to explore the builder."
              : "Try changing the search or filters to find sample invoices."}
          </p>
          <Link className="primary-button" to="/prototypes/invoices/new">
            New invoice
          </Link>
        </div>
      ) : (
        <div
          className={`invoice-table-scroll ${density === "compact" ? "is-compact" : ""}`}
        >
          <table className="invoice-table">
            <thead>
              <tr>
                {(
                  [
                    ["number", "Number"],
                    ["customer", "Customer"],
                    ["invoiceDate", "Date"],
                    ["dueDate", "Due date"],
                    ["amount", "Amount"],
                    ["balance", "Balance"],
                    ["status", "Status"],
                  ] as const
                ).map(([key, label]) => (
                  <th
                    scope="col"
                    key={key}
                    className={
                      key === "amount" || key === "balance"
                        ? "is-numeric"
                        : undefined
                    }
                    aria-sort={sortKey === key ? sortOrder : "none"}
                  >
                    {key === "status" ? (
                      <span>{label}</span>
                    ) : (
                      sortButton(key, label)
                    )}
                  </th>
                ))}
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((invoice) => {
                const customer = customerFor(invoice);
                const overdue = isOverdue(invoice);
                return (
                  <tr key={invoice.id}>
                    <td>
                      <Link
                        className="invoice-number-link"
                        to={`/prototypes/invoices/new?sample=${encodeURIComponent(invoice.id)}`}
                        aria-label={`Open ${invoice.number} sample in the invoice builder`}
                      >
                        {invoice.number}
                      </Link>
                    </td>
                    <td>
                      <strong className="invoice-customer-name">
                        {customer.name}
                      </strong>
                      <small className="invoice-customer-gstin">
                        {customer.gstin}
                      </small>
                    </td>
                    <td>{formatSampleDate(invoice.invoiceDate)}</td>
                    <td>
                      {overdue ? (
                        <span className="invoice-overdue">
                          {daysOverdue(invoice.dueDate)} days overdue
                        </span>
                      ) : (
                        formatSampleDate(invoice.dueDate)
                      )}
                    </td>
                    <td className="invoice-amount">
                      {formatIndianRupees(invoice.amount)}
                    </td>
                    <td className="invoice-amount">
                      {formatIndianRupees(invoice.balance)}
                    </td>
                    <td>
                      <StatusChip status={invoice.status} />
                    </td>
                    <td>
                      <details className="invoice-row-menu">
                        <summary
                          aria-label={`More — actions for ${invoice.number}`}
                        >
                          More
                        </summary>
                        <div
                          role="group"
                          aria-label={`${invoice.number} actions`}
                        >
                          <Link
                            to={`/prototypes/invoices/new?sample=${encodeURIComponent(invoice.id)}`}
                          >
                            Use as sample
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              setRowMessage(
                                `${invoice.number} is sample-only and cannot be changed.`,
                              )
                            }
                          >
                            View details
                          </button>
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {state === "ready" && filteredRows.length > 0 ? (
        <footer className="invoice-pagination">
          <p>
            Showing {firstItem}-{lastItem} of {filteredRows.length}
          </p>
          <label>
            <span>Rows per page</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
            >
              {[10, 25, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <div className="invoice-page-controls">
            <button
              type="button"
              className="secondary-button"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </button>
            <span>
              Page {currentPage} of {pageCount}
            </span>
            <button
              type="button"
              className="secondary-button"
              aria-label="Next page"
              disabled={currentPage === pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
          </div>
        </footer>
      ) : null}
      {rowMessage ? (
        <p
          className="sr-only"
          role="status"
          onAnimationEnd={() => setRowMessage("")}
        >
          {rowMessage}
        </p>
      ) : null}
    </section>
  );
}

function newLine(id: string): InvoiceLineDraft {
  return {
    id,
    item: "",
    hsnSac: "",
    quantity: "1",
    rate: "",
    discountPercent: "0",
    taxRate: "18",
  };
}

function initialInvoiceDraft(sampleId?: string): InvoiceDraft {
  const sample = sampleInvoices.find((invoice) => invoice.id === sampleId);
  if (!sample) {
    return {
      customerId: "",
      invoiceDate: today,
      dueDate: today,
      paymentTerms: "Net 30",
      reference: "",
      notes: "",
      terms: "",
      lines: [],
    };
  }
  return {
    customerId: sample.customerId,
    invoiceDate: sample.invoiceDate,
    dueDate: sample.dueDate,
    paymentTerms: "Net 30",
    reference: sample.number,
    notes: "",
    terms: "",
    lines: [
      {
        id: "sample-copy-line",
        item: "Sample copied line item",
        hsnSac: "9983",
        quantity: "1",
        rate: sample.amount,
        discountPercent: "0",
        taxRate: "0",
      },
    ],
  };
}

function fieldId(field: string): string {
  return `invoice-${field.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function InvoiceFieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <small className="invoice-field-error" id={id}>
      {message}
    </small>
  ) : null;
}

function InvoiceDialog({
  mode,
  onClose,
  onConfirm,
  returnFocus,
}: {
  mode: "issue" | "discard";
  onClose: () => void;
  onConfirm: () => void;
  returnFocus: { current: HTMLElement | null };
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const focusTarget = returnFocus.current;
    cancelRef.current?.focus();
    return () => {
      if (focusTarget?.isConnected) focusTarget.focus();
    };
  }, [returnFocus]);
  const issue = mode === "issue";

  return (
    <div
      className="invoice-dialog-backdrop"
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
          return;
        }
        if (event.key !== "Tab" || !dialogRef.current) return;
        const controls = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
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
      }}
    >
      <section
        className="invoice-dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invoice-dialog-title"
        aria-describedby="invoice-dialog-description"
      >
        <h2 id="invoice-dialog-title">
          {issue ? "Issue this invoice?" : "Discard invoice changes?"}
        </h2>
        <p id="invoice-dialog-description">
          {issue
            ? "Issuing allocates the invoice number on the server and locks the invoice. Corrections use credit notes."
            : "Your unsaved changes will be lost if you leave this page."}
        </p>
        <div className="invoice-dialog-actions">
          <button
            type="button"
            className="secondary-button"
            ref={cancelRef}
            onClick={onClose}
          >
            {issue ? "Keep editing" : "Stay on this page"}
          </button>
          <button
            type="button"
            className={issue ? "primary-button" : "danger-button"}
            onClick={onConfirm}
          >
            {issue ? "Confirm issue" : "Discard changes"}
          </button>
        </div>
      </section>
    </div>
  );
}

export function InvoiceBuilderPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialDraft = useMemo(
    () =>
      initialInvoiceDraft(
        new URLSearchParams(location.search).get("sample") ?? undefined,
      ),
    [location.search],
  );
  const [draft, setDraft] = useState(initialDraft);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [dialogMode, setDialogMode] = useState<"issue" | "discard" | null>(
    null,
  );
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [issueResult, setIssueResult] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const lineItemsRef = useRef<HTMLDivElement>(null);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const lineId = useRef(0);

  const errors = useMemo(
    () => (attempted ? validateInvoiceDraft(draft) : {}),
    [attempted, draft],
  );
  const customer = sampleCustomers.find(
    (entry) => entry.id === draft.customerId,
  );
  const customerState = customer?.stateCode ?? SAMPLE_SUPPLIER_STATE;
  const summaryResult = useMemo(() => {
    try {
      return {
        summary: calculateInvoiceSummary(
          draft.lines,
          SAMPLE_SUPPLIER_STATE,
          customerState,
        ),
        error: "",
      };
    } catch {
      return {
        summary: null,
        error:
          "Totals are unavailable until each line has valid quantity, rate, discount, and tax values.",
      };
    }
  }, [customerState, draft.lines]);

  useEffect(() => {
    if (attempted && Object.keys(errors).length > 0) {
      summaryRef.current?.focus();
    }
  }, [attempted, errors]);

  useEffect(() => {
    if (!dirty) return;
    const blockInternalNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.getAttribute("href")?.startsWith("#")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (
        destination.origin === window.location.origin &&
        destination.href !== window.location.href
      ) {
        event.preventDefault();
        event.stopPropagation();
        dialogReturnFocusRef.current = anchor;
        setPendingNavigation(
          `${destination.pathname}${destination.search}${destination.hash}`,
        );
        setDialogMode("discard");
      }
    };
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("click", blockInternalNavigation, true);
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => {
      document.removeEventListener("click", blockInternalNavigation, true);
      window.removeEventListener("beforeunload", warnBeforeUnload);
    };
  }, [dirty]);

  const updateDraft = <K extends keyof InvoiceDraft>(
    key: K,
    value: InvoiceDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice("");
  };

  const updateLine = <K extends keyof InvoiceLineDraft>(
    id: string,
    key: K,
    value: InvoiceLineDraft[K],
  ) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line) =>
        line.id === id ? { ...line, [key]: value } : line,
      ),
    }));
    setDirty(true);
    setNotice("");
  };

  const addLine = (source?: InvoiceLineDraft) => {
    lineId.current += 1;
    const id = `invoice-line-${lineId.current}`;
    setDraft((current) => ({
      ...current,
      lines: [...current.lines, source ? { ...source, id } : newLine(id)],
    }));
    setDirty(true);
  };

  const removeLine = (id: string) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.filter((line) => line.id !== id),
    }));
    setDirty(true);
  };

  const validate = (): boolean => {
    setAttempted(true);
    const nextErrors = validateInvoiceDraft(draft);
    if (Object.keys(nextErrors).length > 0) {
      summaryRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;
    setNotice("Draft saved in this prototype session.");
    setDirty(false);
  };

  const handleIssue = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (validate()) {
      dialogReturnFocusRef.current = event.currentTarget;
      setDialogMode("issue");
    }
  };

  const handleDialogConfirm = () => {
    if (dialogMode === "issue") {
      setIssueResult(true);
      setNotice("Issued · invoice number assigned by server.");
      setDirty(false);
      setDialogMode(null);
      return;
    }
    setDirty(false);
    setDialogMode(null);
    if (pendingNavigation) navigate(pendingNavigation);
    setPendingNavigation(null);
  };

  const handleLineKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== "Enter" ||
      !(event.target instanceof HTMLInputElement) ||
      !lineItemsRef.current
    ) {
      return;
    }
    const controls = Array.from(
      lineItemsRef.current.querySelectorAll<HTMLElement>("[data-line-control]"),
    );
    const index = controls.indexOf(event.target);
    if (index >= 0) {
      event.preventDefault();
      controls[index + 1]?.focus();
    }
  };

  const summary = summaryResult.summary;
  const fieldError = (key: string) => errors[key];
  const errorDescription = (key: string) =>
    fieldError(key) ? fieldId(`${key}-error`) : undefined;
  const fieldProps = (key: string) => ({
    id: fieldId(key),
    "aria-invalid": fieldError(key) ? true : undefined,
    "aria-describedby": errorDescription(key),
  });

  return (
    <section className="page-content invoice-builder-page">
      {Object.keys(errors).length > 0 ? (
        <div
          className="invoice-error-summary"
          role="alert"
          tabIndex={-1}
          ref={summaryRef}
          aria-labelledby="invoice-error-summary-title"
        >
          <h2 id="invoice-error-summary-title">
            Fix {Object.keys(errors).length} invoice field
            {Object.keys(errors).length === 1 ? "" : "s"} before continuing
          </h2>
          <ul>
            {Object.entries(errors).map(([key, message]) => (
              <li key={key}>
                <a href={`#${fieldId(key)}`}>{message}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {notice ? (
        <div className="invoice-builder-notice" role="status">
          {notice}
        </div>
      ) : null}

      <form className="invoice-builder-form" onSubmit={handleSubmit} noValidate>
        <div className="invoice-builder-columns">
          <div className="invoice-builder-main">
            <section
              className="invoice-card"
              aria-labelledby="invoice-customer-title"
            >
              <div className="invoice-section-heading">
                <div>
                  <p className="eyebrow">01 · Customer</p>
                  <h2 id="invoice-customer-title">Customer details</h2>
                </div>
              </div>
              <label className="invoice-form-field">
                <span>Customer</span>
                <select
                  {...fieldProps("customerId")}
                  value={draft.customerId}
                  onChange={(event) =>
                    updateDraft("customerId", event.target.value)
                  }
                  aria-describedby={errorDescription("customerId")}
                >
                  <option value="">Select a sample customer</option>
                  {sampleCustomers.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
                <InvoiceFieldError
                  id={fieldId("customerId-error")}
                  message={fieldError("customerId")}
                />
              </label>
              {customer ? (
                <div className="invoice-customer-card" aria-live="polite">
                  <div>
                    <span>GSTIN</span>
                    <strong className="invoice-monospace">
                      {customer.gstin}
                    </strong>
                  </div>
                  <div>
                    <span>Billing address</span>
                    <p>{customer.billingAddress}</p>
                  </div>
                  <div>
                    <span>Shipping address</span>
                    <p>{customer.shippingAddress}</p>
                  </div>
                  <div>
                    <span>State</span>
                    <strong>
                      {customer.stateCode} ·{" "}
                      {customer.stateCode === SAMPLE_SUPPLIER_STATE
                        ? "Maharashtra (sample)"
                        : "Other state (sample)"}
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="invoice-muted">
                  Select a sample customer to view GSTIN and address details.
                </p>
              )}
            </section>

            <section
              className="invoice-card"
              aria-labelledby="invoice-details-title"
            >
              <div className="invoice-section-heading">
                <div>
                  <p className="eyebrow">02 · Document</p>
                  <h2 id="invoice-details-title">Document details</h2>
                </div>
              </div>
              <div className="invoice-details-grid">
                <label className="invoice-form-field">
                  <span>Invoice date</span>
                  <input
                    {...fieldProps("invoiceDate")}
                    type="date"
                    value={draft.invoiceDate}
                    onChange={(event) =>
                      updateDraft("invoiceDate", event.target.value)
                    }
                  />
                  <InvoiceFieldError
                    id={fieldId("invoiceDate-error")}
                    message={fieldError("invoiceDate")}
                  />
                </label>
                <label className="invoice-form-field">
                  <span>Due date</span>
                  <input
                    {...fieldProps("dueDate")}
                    type="date"
                    value={draft.dueDate}
                    onChange={(event) =>
                      updateDraft("dueDate", event.target.value)
                    }
                  />
                  <InvoiceFieldError
                    id={fieldId("dueDate-error")}
                    message={fieldError("dueDate")}
                  />
                </label>
                <label className="invoice-form-field">
                  <span>Payment terms</span>
                  <select
                    value={draft.paymentTerms}
                    onChange={(event) =>
                      updateDraft("paymentTerms", event.target.value)
                    }
                  >
                    <option>Due on receipt</option>
                    <option>Net 15</option>
                    <option>Net 30</option>
                    <option>Net 45</option>
                  </select>
                </label>
                <label className="invoice-form-field">
                  <span>Reference</span>
                  <input
                    value={draft.reference}
                    onChange={(event) =>
                      updateDraft("reference", event.target.value)
                    }
                    placeholder="Optional reference"
                  />
                </label>
              </div>
            </section>

            <section
              className="invoice-card invoice-lines-card"
              id={fieldId("lines")}
              aria-labelledby="invoice-lines-title"
            >
              <div className="invoice-section-heading">
                <div>
                  <p className="eyebrow">03 · Items</p>
                  <h2 id="invoice-lines-title">Line items</h2>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => addLine()}
                >
                  Add line
                </button>
              </div>
              {fieldError("lines") ? (
                <p className="invoice-field-error" role="alert">
                  {fieldError("lines")}
                </p>
              ) : null}
              <div
                className="invoice-line-table-scroll"
                role="region"
                aria-label="Invoice line items"
                tabIndex={0}
                ref={lineItemsRef}
                onKeyDown={handleLineKeyDown}
              >
                <table className="invoice-line-table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">HSN/SAC</th>
                      <th scope="col">Quantity</th>
                      <th scope="col">Rate</th>
                      <th scope="col">Discount %</th>
                      <th scope="col">
                        Tax %{" "}
                        <span className="invoice-sample-rate-label">
                          sample rates
                        </span>
                      </th>
                      <th scope="col" className="is-numeric">
                        Line amount
                      </th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.lines.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="invoice-no-lines">
                          No lines yet. Add a line to begin the invoice.
                        </td>
                      </tr>
                    ) : (
                      draft.lines.map((line, index) => {
                        const linePrefix = `lines.${index}`;
                        let amount: string;
                        try {
                          amount = formatIndianRupees(
                            calculateInvoiceLine(line).amount,
                          );
                        } catch {
                          amount = "—";
                        }
                        return (
                          <tr key={line.id}>
                            <td>
                              <input
                                aria-label={`Item ${index + 1}`}
                                data-line-control
                                value={line.item}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "item",
                                    event.target.value,
                                  )
                                }
                                {...fieldProps(`${linePrefix}.item`)}
                              />
                              <InvoiceFieldError
                                id={fieldId(`${linePrefix}.item-error`)}
                                message={fieldError(`${linePrefix}.item`)}
                              />
                            </td>
                            <td>
                              <input
                                aria-label={`HSN/SAC ${index + 1}`}
                                data-line-control
                                value={line.hsnSac}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "hsnSac",
                                    event.target.value,
                                  )
                                }
                              />
                            </td>
                            <td>
                              <input
                                aria-label={`Quantity ${index + 1}`}
                                data-line-control
                                inputMode="decimal"
                                value={line.quantity}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "quantity",
                                    event.target.value,
                                  )
                                }
                                {...fieldProps(`${linePrefix}.quantity`)}
                              />
                              <InvoiceFieldError
                                id={fieldId(`${linePrefix}.quantity-error`)}
                                message={fieldError(`${linePrefix}.quantity`)}
                              />
                            </td>
                            <td>
                              <input
                                aria-label={`Rate ${index + 1}`}
                                data-line-control
                                inputMode="decimal"
                                value={line.rate}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "rate",
                                    event.target.value,
                                  )
                                }
                                {...fieldProps(`${linePrefix}.rate`)}
                              />
                              <InvoiceFieldError
                                id={fieldId(`${linePrefix}.rate-error`)}
                                message={fieldError(`${linePrefix}.rate`)}
                              />
                            </td>
                            <td>
                              <input
                                aria-label={`Discount % ${index + 1}`}
                                data-line-control
                                inputMode="decimal"
                                value={line.discountPercent}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "discountPercent",
                                    event.target.value,
                                  )
                                }
                                {...fieldProps(`${linePrefix}.discountPercent`)}
                              />
                              <InvoiceFieldError
                                id={fieldId(
                                  `${linePrefix}.discountPercent-error`,
                                )}
                                message={fieldError(
                                  `${linePrefix}.discountPercent`,
                                )}
                              />
                            </td>
                            <td>
                              <select
                                aria-label={`Tax rate ${index + 1}`}
                                data-line-control
                                value={line.taxRate}
                                onChange={(event) =>
                                  updateLine(
                                    line.id,
                                    "taxRate",
                                    event.target.value,
                                  )
                                }
                                {...fieldProps(`${linePrefix}.taxRate`)}
                              >
                                {SAMPLE_TAX_RATES.map((rate) => (
                                  <option key={rate} value={rate}>
                                    {rate}%
                                  </option>
                                ))}
                              </select>
                              <InvoiceFieldError
                                id={fieldId(`${linePrefix}.taxRate-error`)}
                                message={fieldError(`${linePrefix}.taxRate`)}
                              />
                            </td>
                            <td className="invoice-amount">{amount}</td>
                            <td>
                              <div className="invoice-line-actions">
                                <button
                                  type="button"
                                  className="icon-button"
                                  aria-label={`Duplicate line ${index + 1}`}
                                  onClick={() => addLine(line)}
                                >
                                  Duplicate
                                </button>
                                <button
                                  type="button"
                                  className="icon-button"
                                  aria-label={`Remove line ${index + 1}`}
                                  onClick={() => removeLine(line.id)}
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <p className="invoice-rounding-help">
                Line taxes use half-up rounding to paise. [TBC: CA to confirm]
              </p>
            </section>

            <section
              className="invoice-card"
              aria-labelledby="invoice-notes-title"
            >
              <div className="invoice-section-heading">
                <div>
                  <p className="eyebrow">04 · Notes</p>
                  <h2 id="invoice-notes-title">Notes and terms</h2>
                </div>
              </div>
              <div className="invoice-notes-grid">
                <label className="invoice-form-field">
                  <span>Notes</span>
                  <textarea
                    rows={3}
                    value={draft.notes}
                    onChange={(event) =>
                      updateDraft("notes", event.target.value)
                    }
                    placeholder="Optional customer-facing note"
                  />
                </label>
                <label className="invoice-form-field">
                  <span>Terms and conditions</span>
                  <textarea
                    rows={3}
                    value={draft.terms}
                    onChange={(event) =>
                      updateDraft("terms", event.target.value)
                    }
                    placeholder="Optional terms"
                  />
                </label>
              </div>
            </section>
            <p className="invoice-approval-placeholder">
              Approval step: pending maker-checker design
            </p>
          </div>

          <aside
            className="invoice-summary-column"
            aria-label="Invoice summary"
          >
            <section className="invoice-summary-card">
              <div className="invoice-summary-heading">
                <p className="eyebrow">Live calculation · sample only</p>
                <h2>Invoice summary</h2>
              </div>
              <p className="invoice-tax-warning" role="note">
                Tax shown here is illustrative. The server computes the
                authoritative tax.
              </p>
              <p className="invoice-rate-caption">
                Tax rates: 0%, 5%, 12%, 18%, 28% — sample rates, not
                authoritative.
              </p>
              <div className="invoice-place-of-supply">
                {customer ? (
                  <>
                    <strong>
                      {summary?.intraState
                        ? "Intra-state supply"
                        : "Inter-state supply"}
                    </strong>
                    <span>
                      Supplier state {SAMPLE_SUPPLIER_STATE}
                      {summary?.intraState ? " matches " : " differs from "}
                      customer state {customer.stateCode};{" "}
                      {summary?.intraState
                        ? "CGST + SGST apply."
                        : "IGST applies."}
                    </span>
                  </>
                ) : (
                  <span>
                    Select a customer to determine place of supply and tax
                    split.
                  </span>
                )}
              </div>
              {summaryResult.error ? (
                <p className="invoice-calculation-error" role="status">
                  {summaryResult.error}
                </p>
              ) : null}
              <dl className="invoice-totals">
                <div>
                  <dt>Subtotal</dt>
                  <dd>
                    {summary ? formatIndianRupees(summary.subtotal) : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>
                    {summary
                      ? `− ${formatIndianRupees(summary.discount)}`
                      : "—"}
                  </dd>
                </div>
                <div className="invoice-total-emphasis">
                  <dt>Taxable value</dt>
                  <dd>{summary ? formatIndianRupees(summary.taxable) : "—"}</dd>
                </div>
                {summary?.intraState ? (
                  <>
                    <div>
                      <dt>CGST</dt>
                      <dd>{formatIndianRupees(summary.cgst)}</dd>
                    </div>
                    <div>
                      <dt>SGST</dt>
                      <dd>{formatIndianRupees(summary.sgst)}</dd>
                    </div>
                  </>
                ) : (
                  <div>
                    <dt>IGST</dt>
                    <dd>{summary ? formatIndianRupees(summary.igst) : "—"}</dd>
                  </div>
                )}
                <div>
                  <dt>Round-off</dt>
                  <dd>
                    {summary ? formatIndianRupees(summary.roundOff) : "—"}
                  </dd>
                </div>
                <div className="invoice-grand-total">
                  <dt>Total</dt>
                  <dd>{summary ? formatIndianRupees(summary.total) : "—"}</dd>
                </div>
              </dl>
              <div className="invoice-total-words">
                <span>Total in words</span>
                <strong>
                  {summary?.totalInWords ??
                    "Complete valid line values to calculate."}
                </strong>
              </div>
              <p className="invoice-rounding-note">
                Round-off uses half-up rounding to the nearest rupee. [TBC: CA
                to confirm]
              </p>
            </section>
          </aside>
        </div>

        <footer className="invoice-action-bar">
          <div>
            <Link
              className="secondary-button"
              to="/prototypes/invoices"
              onClick={(event) => {
                if (!dirty) return;
                event.preventDefault();
                dialogReturnFocusRef.current = event.currentTarget;
                setPendingNavigation("/prototypes/invoices");
                setDialogMode("discard");
              }}
            >
              Cancel
            </Link>
            <span className="invoice-dirty-state" aria-live="polite">
              {dirty
                ? "Unsaved changes"
                : "All changes are local to this prototype"}
            </span>
          </div>
          <div className="invoice-action-buttons">
            <button type="submit" className="secondary-button">
              Save draft
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={handleIssue}
            >
              Issue
            </button>
          </div>
        </footer>
      </form>

      {issueResult ? (
        <div className="invoice-issued-result" role="status">
          <strong>Status: Issued</strong>
          <span>Invoice number: assigned by server</span>
        </div>
      ) : null}

      {dialogMode ? (
        <InvoiceDialog
          mode={dialogMode}
          returnFocus={dialogReturnFocusRef}
          onClose={() => {
            setDialogMode(null);
            setPendingNavigation(null);
          }}
          onConfirm={handleDialogConfirm}
        />
      ) : null}
    </section>
  );
}
