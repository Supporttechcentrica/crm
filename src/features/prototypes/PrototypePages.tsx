import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { newIdempotencyKey } from "../../shared/api/httpClient";
import {
  compareMoney,
  formatIndianRupees,
  subtractMoney,
} from "../../shared/lib/money";
import { DashboardPreviewContext } from "../shell/DashboardPreviewContext";
import { receiptCustomers, receiptInvoices } from "./receiptFixtures";
import {
  allocateOldestFirst,
  summarize,
  validateAllocationAmount,
  validateReceiptAmount,
  validateReceiptDraft,
  type ReceiptAllocationSummary,
  type ReceiptDraft,
  type ReceiptFormErrors,
} from "./receiptAllocation";
import "./receipt.css";

type ReceiptDialogMode = "customer" | "save" | "discard";
type ReceiptState = "ready" | "loading" | "empty" | "error";
type ReceiptAllocationError = {
  id: string;
  invoiceId: string;
  message: string;
};

const today = new Date().toISOString().slice(0, 10);
const emptyDraft: ReceiptDraft = {
  customerId: receiptCustomers[0].id,
  receiptDate: today,
  paymentMode: "cash",
  reference: "",
  amount: "",
  notes: "",
};

function formatReceiptDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function overdueDays(dueDate: string): number {
  const todayTime = Date.parse(`${today}T00:00:00Z`);
  const dueTime = Date.parse(`${dueDate}T00:00:00Z`);
  return Math.max(0, Math.floor((todayTime - dueTime) / 86_400_000));
}

function fieldId(field: string): string {
  return `receipt-${field.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function formatRupeesWithoutSymbol(value: string): string {
  return formatIndianRupees(value).replace("₹ ", "");
}

function ReceiptDialog({
  mode,
  onCancel,
  onConfirm,
  returnFocus,
}: {
  mode: ReceiptDialogMode;
  onCancel: () => void;
  onConfirm: () => void;
  returnFocus: { current: HTMLElement | null };
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const focusTarget = returnFocus.current;

  useEffect(() => {
    cancelRef.current?.focus();
    return () => {
      if (focusTarget?.isConnected) {
        focusTarget.focus();
      }
    };
  }, [focusTarget]);

  const dialogCopy = {
    customer: {
      title: "Change customer and clear allocations?",
      description:
        "Changing the customer clears every current invoice allocation.",
      cancel: "Keep current customer",
      confirm: "Change customer",
    },
    save: {
      title: "Save this receipt?",
      description:
        "A real receipt would post to the ledger on the server. Nothing is saved in this prototype.",
      cancel: "Review receipt",
      confirm: "Confirm save",
    },
    discard: {
      title: "Discard receipt changes?",
      description: "Your unsaved receipt changes will be lost if you leave.",
      cancel: "Stay on this page",
      confirm: "Discard changes",
    },
  }[mode];

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) {
      return;
    }
    const controls = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (controls.length === 0) {
      return;
    }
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

  return (
    <div className="receipt-dialog-backdrop" onKeyDown={handleKeyDown}>
      <section
        className="receipt-dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-dialog-title"
        aria-describedby="receipt-dialog-description"
      >
        <h2 id="receipt-dialog-title">{dialogCopy.title}</h2>
        <p id="receipt-dialog-description">{dialogCopy.description}</p>
        <div className="receipt-dialog-actions">
          <button
            type="button"
            className="secondary-button"
            ref={cancelRef}
            onClick={onCancel}
          >
            {dialogCopy.cancel}
          </button>
          <button
            type="button"
            className={mode === "discard" ? "danger-button" : "primary-button"}
            onClick={onConfirm}
          >
            {dialogCopy.confirm}
          </button>
        </div>
      </section>
    </div>
  );
}

export function ReceiptPrototypePage() {
  const preview = useContext(DashboardPreviewContext);
  const state: ReceiptState = preview?.state ?? "ready";
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ReceiptDraft>(emptyDraft);
  const [allocationInputs, setAllocationInputs] = useState<
    Record<string, string>
  >({});
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [dialogMode, setDialogMode] = useState<ReceiptDialogMode | null>(null);
  const [pendingCustomerId, setPendingCustomerId] = useState("");
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const [saveResult, setSaveResult] = useState(false);
  const [saveAttemptKey, setSaveAttemptKey] = useState("");
  const [notice, setNotice] = useState("");
  const summaryRef = useRef<HTMLDivElement>(null);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);

  const customer = receiptCustomers.find(
    (entry) => entry.id === draft.customerId,
  );
  const outstandingInvoices = useMemo(
    () =>
      receiptInvoices
        .filter(
          (invoice) =>
            invoice.customerId === draft.customerId &&
            invoice.status === "issued" &&
            compareMoney(invoice.balance, "0") > 0,
        )
        .sort(
          (left, right) =>
            left.dueDate.localeCompare(right.dueDate) ||
            left.number.localeCompare(right.number),
        ),
    [draft.customerId],
  );
  const formErrors: ReceiptFormErrors = useMemo(
    () => (attempted ? validateReceiptDraft(draft, today) : {}),
    [attempted, draft],
  );
  const allocationErrors: ReceiptAllocationError[] = useMemo(
    () =>
      outstandingInvoices.flatMap((invoice) => {
        const message = validateAllocationAmount(
          allocationInputs[invoice.id] ?? "",
          invoice.balance,
        );
        return message
          ? [
              {
                id: fieldId(`allocation-${invoice.id}-error`),
                invoiceId: invoice.id,
                message,
              },
            ]
          : [];
      }),
    [allocationInputs, outstandingInvoices],
  );
  const allocationErrorsByInvoice = useMemo(
    () =>
      new Map(
        allocationErrors.map((error) => [error.invoiceId, error.message]),
      ),
    [allocationErrors],
  );
  const validAllocationValues = outstandingInvoices.flatMap((invoice) => {
    const value = allocationInputs[invoice.id] ?? "";
    if (!allocationErrorsByInvoice.has(invoice.id) && value.trim().length > 0) {
      return [value];
    }
    return [];
  });
  const amountError = draft.amount
    ? validateReceiptAmount(draft.amount)
    : attempted
      ? validateReceiptAmount(draft.amount)
      : undefined;
  const summary: ReceiptAllocationSummary | null =
    amountError || !draft.amount
      ? null
      : summarize(draft.amount, validAllocationValues);
  const overAmount =
    summary?.status === "over"
      ? subtractMoney(summary.allocated, draft.amount)
      : "0.00";
  const formErrorEntries = Object.entries(formErrors);
  const errorSummaryEntries = [
    ...formErrorEntries.map(([field, message]) => ({
      id: fieldId(field),
      message,
    })),
    ...allocationErrors.map((error) => ({
      id: fieldId(`allocation-${error.invoiceId}`),
      message: error.message,
    })),
  ];

  useEffect(() => {
    if (attempted && errorSummaryEntries.length > 0) {
      summaryRef.current?.focus();
    }
  }, [attempted, errorSummaryEntries.length]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const blockInternalNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) {
        return;
      }
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      if (anchor.getAttribute("href")?.startsWith("#")) {
        return;
      }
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

  const setPreviewState = (next: ReceiptState) => preview?.setState(next);
  const visibleInvoices = state === "empty" ? [] : outstandingInvoices;
  const hasAllocations = Object.values(allocationInputs).some(
    (value) => value.trim().length > 0,
  );

  const changeCustomer = (customerId: string) => {
    setDraft((current) => ({ ...current, customerId }));
    setAllocationInputs({});
    setDirty(true);
    setAttempted(false);
    setPendingCustomerId("");
  };

  const handleCustomerChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextCustomerId = event.target.value;
    if (nextCustomerId === draft.customerId) {
      return;
    }
    if (hasAllocations) {
      dialogReturnFocusRef.current = event.currentTarget;
      setPendingCustomerId(nextCustomerId);
      setDialogMode("customer");
      return;
    }
    changeCustomer(nextCustomerId);
  };

  const updateDraft = <K extends keyof ReceiptDraft>(
    key: K,
    value: ReceiptDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice("");
  };

  const updateAllocation = (invoiceId: string, value: string) => {
    setAllocationInputs((current) => ({ ...current, [invoiceId]: value }));
    setDirty(true);
  };

  const handleAllocateOldestFirst = () => {
    const result = allocateOldestFirst(draft.amount, outstandingInvoices);
    setAllocationInputs(
      Object.fromEntries(
        result.allocations.map(({ invoiceId, amount }) => [invoiceId, amount]),
      ),
    );
    setDirty(true);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAttempted(true);
    const nextErrors = validateReceiptDraft(draft, today);
    const nextAllocationErrors = outstandingInvoices.flatMap((invoice) =>
      validateAllocationAmount(
        allocationInputs[invoice.id] ?? "",
        invoice.balance,
      )
        ? [invoice.id]
        : [],
    );
    if (
      Object.keys(nextErrors).length > 0 ||
      nextAllocationErrors.length > 0 ||
      summary?.status === "over"
    ) {
      summaryRef.current?.focus();
      return;
    }
    if (!saveAttemptKey) {
      setSaveAttemptKey(newIdempotencyKey());
    }
    dialogReturnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setDialogMode("save");
  };

  const handleDialogCancel = () => {
    setDialogMode(null);
    setPendingCustomerId("");
    setPendingNavigation(null);
  };

  const handleDialogConfirm = () => {
    if (dialogMode === "customer") {
      changeCustomer(pendingCustomerId);
    } else if (dialogMode === "save") {
      setSaveResult(true);
      setDirty(false);
      setNotice("Receipt confirmation completed in this prototype.");
    } else if (dialogMode === "discard") {
      setDirty(false);
      if (pendingNavigation) {
        navigate(pendingNavigation);
      }
      setPendingNavigation(null);
    }
    setDialogMode(null);
  };

  const inputErrorId = (field: string, message?: string) =>
    message ? fieldId(`${field}-error`) : undefined;
  const allocationMessage = (invoiceId: string) =>
    allocationErrorsByInvoice.get(invoiceId);
  const showErrorSummary = attempted && errorSummaryEntries.length > 0;
  const saveDisabled = summary?.status === "over" || saveResult;

  return (
    <section className="receipt-page" aria-label="Receipt allocation">
      {showErrorSummary ? (
        <div
          className="receipt-error-summary"
          role="alert"
          tabIndex={-1}
          ref={summaryRef}
          aria-labelledby="receipt-error-summary-title"
        >
          <h2 id="receipt-error-summary-title">
            Fix {errorSummaryEntries.length} receipt field
            {errorSummaryEntries.length === 1 ? "" : "s"} before continuing
          </h2>
          <ul>
            {errorSummaryEntries.map(({ id, message }) => (
              <li key={id}>
                <a href={`#${id}`}>{message}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {notice ? (
        <div className="receipt-notice" role="status">
          {notice}
        </div>
      ) : null}

      <form className="receipt-form" onSubmit={handleSubmit} noValidate>
        <div className="receipt-workspace-grid">
          <section
            className="receipt-card receipt-details"
            aria-labelledby="receipt-details-title"
          >
            <div className="receipt-section-heading">
              <div>
                <p className="eyebrow">01 · Receipt</p>
                <h2 id="receipt-details-title">Receipt details</h2>
              </div>
            </div>

            <label className="receipt-field">
              <span>Customer</span>
              <select
                id={fieldId("customerId")}
                value={draft.customerId}
                onChange={handleCustomerChange}
                aria-invalid={formErrors.customerId ? true : undefined}
                aria-describedby={inputErrorId(
                  "customerId",
                  formErrors.customerId,
                )}
              >
                <option value="">Select a sample customer</option>
                {receiptCustomers.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
              {formErrors.customerId ? (
                <small
                  className="receipt-field-error"
                  id={fieldId("customerId-error")}
                >
                  {formErrors.customerId}
                </small>
              ) : null}
            </label>

            {customer ? (
              <dl className="receipt-customer-facts">
                <div>
                  <dt>GSTIN</dt>
                  <dd className="receipt-monospace">{customer.gstin}</dd>
                </div>
                <div>
                  <dt>State</dt>
                  <dd>{customer.stateCode} · sample state</dd>
                </div>
              </dl>
            ) : null}

            <label className="receipt-field">
              <span>Receipt date</span>
              <input
                id={fieldId("receiptDate")}
                type="date"
                max={today}
                value={draft.receiptDate}
                onChange={(event) =>
                  updateDraft("receiptDate", event.target.value)
                }
                aria-invalid={formErrors.receiptDate ? true : undefined}
                aria-describedby={inputErrorId(
                  "receiptDate",
                  formErrors.receiptDate,
                )}
              />
              {formErrors.receiptDate ? (
                <small
                  className="receipt-field-error"
                  id={fieldId("receiptDate-error")}
                >
                  {formErrors.receiptDate}
                </small>
              ) : null}
            </label>

            <label className="receipt-field">
              <span>Payment mode</span>
              <select
                id={fieldId("paymentMode")}
                value={draft.paymentMode}
                onChange={(event) =>
                  updateDraft(
                    "paymentMode",
                    event.target.value as ReceiptDraft["paymentMode"],
                  )
                }
                aria-invalid={formErrors.paymentMode ? true : undefined}
                aria-describedby={inputErrorId(
                  "paymentMode",
                  formErrors.paymentMode,
                )}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cheque">Cheque</option>
              </select>
              {formErrors.paymentMode ? (
                <small
                  className="receipt-field-error"
                  id={fieldId("paymentMode-error")}
                >
                  {formErrors.paymentMode}
                </small>
              ) : null}
            </label>

            <label className="receipt-field">
              <span>Reference</span>
              <input
                id={fieldId("reference")}
                value={draft.reference}
                onChange={(event) =>
                  updateDraft("reference", event.target.value)
                }
                placeholder={
                  draft.paymentMode === "cash"
                    ? "Optional for cash"
                    : "Required for this payment mode"
                }
                aria-invalid={formErrors.reference ? true : undefined}
                aria-describedby={inputErrorId(
                  "reference",
                  formErrors.reference,
                )}
              />
              {formErrors.reference ? (
                <small
                  className="receipt-field-error"
                  id={fieldId("reference-error")}
                >
                  {formErrors.reference}
                </small>
              ) : null}
            </label>

            <label className="receipt-field">
              <span>Amount (Rs)</span>
              <input
                id={fieldId("amount")}
                inputMode="decimal"
                value={draft.amount}
                onChange={(event) => updateDraft("amount", event.target.value)}
                aria-invalid={amountError ? true : undefined}
                aria-describedby={inputErrorId("amount", amountError)}
              />
              {amountError ? (
                <small
                  className="receipt-field-error"
                  id={fieldId("amount-error")}
                >
                  {amountError}
                </small>
              ) : null}
            </label>

            <label className="receipt-field">
              <span>Notes</span>
              <textarea
                id={fieldId("notes")}
                rows={3}
                value={draft.notes}
                onChange={(event) => updateDraft("notes", event.target.value)}
              />
            </label>
          </section>

          <section
            className="receipt-card receipt-outstanding"
            aria-labelledby="receipt-invoices-title"
          >
            <div className="receipt-section-heading">
              <div>
                <p className="eyebrow">02 · Allocation</p>
                <h2 id="receipt-invoices-title">Outstanding invoices</h2>
                <p>
                  {customer
                    ? `Issued invoices with a balance for ${customer.name}.`
                    : "Select a customer to review outstanding invoices."}
                </p>
              </div>
              <div className="receipt-allocation-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    Boolean(validateReceiptAmount(draft.amount)) ||
                    outstandingInvoices.length === 0 ||
                    state !== "ready"
                  }
                  onClick={handleAllocateOldestFirst}
                >
                  Allocate oldest first
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={!hasAllocations}
                  onClick={() => {
                    setAllocationInputs({});
                    setDirty(true);
                  }}
                >
                  Clear allocations
                </button>
              </div>
            </div>

            {state === "loading" ? (
              <div className="receipt-state-panel" aria-busy="true">
                <p role="status">Loading sample outstanding invoices.</p>
                <span className="receipt-skeleton" />
                <span className="receipt-skeleton" />
                <span className="receipt-skeleton" />
              </div>
            ) : state === "error" ? (
              <div className="receipt-state-panel" role="alert">
                <h3>Outstanding invoices unavailable</h3>
                <p>Sample invoice records could not be loaded.</p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setPreviewState("ready")}
                >
                  Retry
                </button>
              </div>
            ) : visibleInvoices.length === 0 ? (
              <div className="receipt-state-panel">
                <h3>No outstanding invoices</h3>
                <p>
                  This sample customer has no issued invoices with a remaining
                  balance.
                </p>
              </div>
            ) : (
              <div className="receipt-table-scroll">
                <table className="receipt-table">
                  <thead>
                    <tr>
                      <th scope="col">Number</th>
                      <th scope="col">Date</th>
                      <th scope="col">Due date</th>
                      <th scope="col" className="receipt-numeric">
                        Total
                      </th>
                      <th scope="col" className="receipt-numeric">
                        Balance
                      </th>
                      <th scope="col">Allocate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleInvoices.map((invoice) => {
                      const allocationError = allocationMessage(invoice.id);
                      const allocationInputId = fieldId(
                        `allocation-${invoice.id}`,
                      );
                      const allocationErrorId = allocationError
                        ? fieldId(`allocation-${invoice.id}-error`)
                        : undefined;
                      const overdue = overdueDays(invoice.dueDate);
                      return (
                        <tr key={invoice.id}>
                          <td className="receipt-monospace">
                            {invoice.number}
                          </td>
                          <td>{formatReceiptDate(invoice.invoiceDate)}</td>
                          <td>
                            {overdue > 0 ? (
                              <span className="receipt-overdue">
                                Overdue by {overdue} days
                              </span>
                            ) : (
                              formatReceiptDate(invoice.dueDate)
                            )}
                          </td>
                          <td className="receipt-numeric">
                            {formatIndianRupees(invoice.total)}
                          </td>
                          <td className="receipt-numeric">
                            {formatIndianRupees(invoice.balance)}
                          </td>
                          <td>
                            <label
                              className="sr-only"
                              htmlFor={allocationInputId}
                            >
                              Allocate to {invoice.number}
                            </label>
                            <input
                              id={allocationInputId}
                              className="receipt-allocation-input"
                              inputMode="decimal"
                              value={allocationInputs[invoice.id] ?? ""}
                              onChange={(event) =>
                                updateAllocation(invoice.id, event.target.value)
                              }
                              aria-invalid={allocationError ? true : undefined}
                              aria-describedby={allocationErrorId}
                            />
                            {allocationError ? (
                              <small
                                className="receipt-field-error"
                                id={allocationErrorId}
                              >
                                {allocationError}
                              </small>
                            ) : null}
                            <button
                              type="button"
                              className="receipt-fill-balance"
                              onClick={() =>
                                updateAllocation(invoice.id, invoice.balance)
                              }
                            >
                              Fill balance
                            </button>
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

        <aside
          className={`receipt-summary-bar${summary ? ` is-${summary.status}` : ""}`}
          aria-label="Receipt summary"
        >
          <div className="receipt-summary-value">
            <span>Received</span>
            <strong>
              {amountError || !draft.amount
                ? "—"
                : formatIndianRupees(draft.amount)}
            </strong>
          </div>
          <div className="receipt-summary-value">
            <span>Allocated</span>
            <strong>{formatIndianRupees(summary?.allocated ?? "0.00")}</strong>
          </div>
          <div className="receipt-summary-value">
            <span>Unallocated</span>
            <strong>
              {summary ? formatIndianRupees(summary.unallocated) : "—"}
            </strong>
          </div>
          {summary?.status === "exact" ? (
            <p className="receipt-summary-message" role="status">
              <span aria-hidden="true">✓</span> Fully allocated.
            </p>
          ) : summary?.status === "advance" ? (
            <p className="receipt-summary-message" role="status">
              <span aria-hidden="true">i</span>
              <strong>Advance.</strong> This amount will be held as an advance
              on the customer&apos;s account.
            </p>
          ) : summary?.status === "over" ? (
            <p className="receipt-summary-message" role="alert">
              <span aria-hidden="true">!</span> Allocated amount exceeds the
              receipt by Rs {formatRupeesWithoutSymbol(overAmount)}.
            </p>
          ) : null}
        </aside>

        <footer className="receipt-action-bar">
          <div>
            <Link className="secondary-button" to="/prototypes/invoices">
              Cancel
            </Link>
            <span className="receipt-dirty-state" aria-live="polite">
              {dirty
                ? "Unsaved receipt changes"
                : "All changes are local to this prototype"}
            </span>
          </div>
          <button
            type="submit"
            className="primary-button"
            disabled={saveDisabled}
          >
            Save receipt
          </button>
        </footer>
      </form>

      {import.meta.env.DEV && saveAttemptKey ? (
        <aside className="receipt-idempotency" aria-label="Development details">
          <span>Save attempt idempotency key</span>
          <code>{saveAttemptKey}</code>
        </aside>
      ) : null}

      {saveResult ? (
        <section className="receipt-result" role="status">
          <h2>Receipt confirmed in this prototype</h2>
          <p>Receipt number: assigned by server</p>
          <p>Nothing was posted or saved.</p>
        </section>
      ) : null}

      {dialogMode ? (
        <ReceiptDialog
          mode={dialogMode}
          returnFocus={dialogReturnFocusRef}
          onCancel={handleDialogCancel}
          onConfirm={handleDialogConfirm}
        />
      ) : null}
    </section>
  );
}

export function ExecutiveDashboardPage() {
  return (
    <section className="panel">
      <h2>Executive summary preview</h2>
      <div className="executive-grid">
        <div className="mini-card">
          <span>Gross revenue</span>
          <strong>₹ 48.8L</strong>
        </div>
        <div className="mini-card">
          <span>Collections</span>
          <strong>92.4%</strong>
        </div>
        <div className="mini-card">
          <span>GST compliance</span>
          <strong>98.2%</strong>
        </div>
      </div>
    </section>
  );
}
