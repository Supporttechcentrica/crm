import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { ApiError, newIdempotencyKey } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { formatIndianRupees } from "../../shared/lib/money";
import { can, type Permission } from "../../shared/permissions";
import { FinancePagination } from "../../shared/components/FinancePagination";
import {
  getPaymentDataSource,
  type DepositAccount,
  type PaymentMethod,
} from "../payments/paymentDataSource";
import type { Party } from "./types";
import {
  getPartyDocumentsDataSource,
  type DocumentLog,
  type PartyDocument,
  type PartyDocumentInput,
  type PartyDocumentStatus,
  type PartyDocumentType,
  type PartyDocumentUploadResult,
  type PartyDocumentsDataSource,
  type PendingSummary,
} from "./partyDocumentsDataSource";

type Props = {
  party: Party;
  companyId: string;
  permissions: Permission[];
  onAccountingChange?: () => Promise<void> | void;
  pendingSummaryState?: {
    value: PendingSummary | null;
    loading: boolean;
    error: string;
    retry: () => Promise<void> | void;
  };
};
type Panel =
  | { kind: "upload" }
  | { kind: "view"; document: PartyDocument }
  | { kind: "enter"; document: PartyDocument }
  | { kind: "edit"; document: PartyDocument }
  | { kind: "details"; document: PartyDocument }
  | { kind: "payment"; document: PartyDocument }
  | { kind: "reason"; document: PartyDocument; action: "cancel" | "dispute" }
  | { kind: "delete"; document: PartyDocument }
  | null;
type Reconciliation =
  { kind: "upload" } | { kind: "enter"; documentId: string } | null;
type FieldErrors = Record<string, string[]>;
type LinkedBillCheck = { status?: string; error?: string };
type DocumentFilters = {
  status: PartyDocumentStatus | "";
  type: PartyDocumentType | "";
  date_from: string;
  date_to: string;
};

const initialFilters: DocumentFilters = {
  status: "",
  type: "",
  date_from: "",
  date_to: "",
};

const statusNames: Record<PartyDocumentStatus, string> = {
  not_entered: "Not entered",
  entered: "Entered",
  partially_paid: "Partially paid",
  paid: "Paid",
  disputed: "Disputed",
  cancelled: "Cancelled",
};

const typeNames: Record<PartyDocumentType, string> = {
  bill: "Bill",
  invoice: "Invoice",
  agreement: "Agreement",
  expense: "Expense",
  credit_note: "Credit note",
  debit_note: "Debit note",
  other: "Other",
};

const documentTypes = Object.keys(typeNames) as PartyDocumentType[];

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateLabel(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(date);
}

function rupees(value?: string | number | null) {
  if (value === undefined || value === null || value === "") return "—";
  try {
    return formatIndianRupees(value);
  } catch {
    return "—";
  }
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return "You do not have permission to perform this action.";
    }
    return getApiErrorMessage(error);
  }
  return getApiErrorMessage(error, "The request could not be completed.");
}

function firstError(errors: FieldErrors, field: string) {
  return errors[field]?.[0] ?? errors[field.replaceAll(".", "_")]?.[0];
}

function isPdf(document: PartyDocument) {
  return (
    document.mime_type === "application/pdf" ||
    /\.pdf$/i.test(document.file_name)
  );
}

function paymentTerms(document: PartyDocument) {
  return document.payment_terms_days ?? 0;
}

function hasOutstandingBalance(value?: string | number | null) {
  const amount = String(value ?? "").trim();
  return /^\d+(?:\.\d+)?$/.test(amount) && /[1-9]/.test(amount);
}

function isAmbiguousRequest(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.kind === "network" || error.kind === "timeout")
  );
}

function addDays(date: string, days: number) {
  if (!date) return "";
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return "";
  parsed.setDate(parsed.getDate() + days);
  return localDate(parsed);
}

function FocusPanel({
  title,
  className,
  onClose,
  children,
}: {
  title: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = panelRef.current;
    const focusable = panel?.querySelector<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    );
    focusable?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="party-documents-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        className={className}
        role="dialog"
        aria-modal="true"
        aria-labelledby="party-documents-panel-title"
      >
        <header className="party-documents-panel-header">
          <h2 id="party-documents-panel-title">{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function PartyDocumentsSection({
  party,
  companyId,
  permissions,
  onAccountingChange,
  pendingSummaryState,
}: Props) {
  const [localSummary, setLocalSummary] = useState<PendingSummary | null>(null);
  const [documents, setDocuments] = useState<PartyDocument[]>([]);
  const [linkedBillChecks, setLinkedBillChecks] = useState<
    Record<string, LinkedBillCheck>
  >({});
  const [logs, setLogs] = useState<DocumentLog[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [lastPage, setLastPage] = useState(1);
  const [filters, setFilters] = useState(initialFilters);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState("");
  const today = localDate();
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadedVendorBill, setUploadedVendorBill] =
    useState<PartyDocumentUploadResult | null>(null);
  const [uploadTaxDetailsOpen, setUploadTaxDetailsOpen] = useState(false);
  const [uploadType, setUploadType] = useState<PartyDocumentType>(
    party.type === "vendor" ? "bill" : "invoice",
  );
  const [receivedDate, setReceivedDate] = useState(today);
  const [entryDate, setEntryDate] = useState("");
  const [entryTerms, setEntryTerms] = useState(0);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<DepositAccount[]>([]);
  const [paymentConfigLoading, setPaymentConfigLoading] = useState(false);
  const [paymentConfigError, setPaymentConfigError] = useState("");
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("");
  const [selectedPaymentAccount, setSelectedPaymentAccount] = useState("");
  const [reconciliation, setReconciliation] = useState<Reconciliation>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [reload, setReload] = useState(0);
  const focusReturn = useRef<HTMLElement | null>(null);
  const paymentLoadController = useRef<AbortController | null>(null);
  const paymentIdempotency = useRef<{
    documentId: string;
    key: string;
    payload: string;
  } | null>(null);
  const api = useMemo(
    () => getPartyDocumentsDataSource(companyId, party.type),
    [companyId, party.type],
  );
  const summary = pendingSummaryState
    ? pendingSummaryState.value
    : localSummary;
  const summaryLoading = pendingSummaryState
    ? pendingSummaryState.loading
    : loading;
  const summaryError = pendingSummaryState?.error ?? "";
  const hasControlledSummary = pendingSummaryState !== undefined;
  const canUpload = can("party.manage", permissions);
  const canEdit = can("party.manage", permissions);
  const canViewSales = can("sales.view", permissions);
  const canManageTransaction = can(
    party.type === "vendor" ? "purchase.manage" : "sales.manage",
    permissions,
  );
  const canEnter =
    party.type === "vendor"
      ? can("purchase.manage", permissions)
      : party.type === "customer"
        ? can("sales.manage", permissions)
        : can("sales.manage", permissions) ||
          can("purchase.manage", permissions);
  const canPay = can("payment.manage", permissions);
  const canDispute = canEdit || canManageTransaction;
  const canCancel = canManageTransaction;

  const checkLinkedBills = useCallback(
    async (rows: PartyDocument[], signal: AbortSignal) => {
      if (party.type !== "vendor") {
        setLinkedBillChecks({});
        return;
      }
      const eligible = rows.filter(
        (document) =>
          document.linked_bill_id &&
          ["entered", "partially_paid"].includes(document.status) &&
          document.approval_status !== "pending",
      );
      const results = await Promise.all(
        eligible.map(async (document) => {
          try {
            const status = await api.linkedBillStatus(
              String(document.linked_bill_id),
              signal,
            );
            return [document.id, { status }] as const;
          } catch (caught) {
            return [document.id, { error: errorText(caught) }] as const;
          }
        }),
      );
      if (!signal.aborted) setLinkedBillChecks(Object.fromEntries(results));
    },
    [api, party.type],
  );

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setLoadError("");
      try {
        if (hasControlledSummary) {
          const result = await api.list(
            party.id,
            { ...filters, page, per_page: pageSize },
            signal,
          );
          if (signal.aborted) return;
          await checkLinkedBills(result.data, signal);
          if (signal.aborted) return;
          setDocuments(result.data);
          setLastPage(result.last_page);
        } else {
          const [nextSummary, result] = await Promise.all([
            api.summary(party.id, signal),
            api.list(
              party.id,
              { ...filters, page, per_page: pageSize },
              signal,
            ),
          ]);
          if (signal.aborted) return;
          await checkLinkedBills(result.data, signal);
          if (signal.aborted) return;
          setLocalSummary(nextSummary);
          setDocuments(result.data);
          setLastPage(result.last_page);
        }
      } catch (caught) {
        if (!signal.aborted) setLoadError(errorText(caught));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [
      api,
      checkLinkedBills,
      filters,
      hasControlledSummary,
      page,
      pageSize,
      party.id,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal));
    return () => controller.abort();
  }, [load, reload]);

  const refresh = () => setReload((value) => value + 1);
  const retryLoad = () => {
    refresh();
    void pendingSummaryState?.retry();
  };
  const reconcileDocumentList = async () => {
    const result = await api.list(party.id, {
      ...filters,
      page,
      per_page: pageSize,
    });
    const controller = new AbortController();
    await checkLinkedBills(result.data, controller.signal);
    setDocuments(result.data);
    setLastPage(result.last_page);
  };
  const reconcileDocument = async (documentId: string) => {
    const latest = await api.getDocument(party.id, documentId);
    setDocuments((current) =>
      current.map((document) =>
        document.id === latest.id ? latest : document,
      ),
    );
    setPanel((current) =>
      current?.kind === "enter" && current.document.id === latest.id
        ? { kind: "enter", document: latest }
        : current,
    );
    const controller = new AbortController();
    await checkLinkedBills([latest], controller.signal);
  };
  const openPanel = (next: Exclude<Panel, null>) => {
    focusReturn.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setPanel(next);
    setActionError("");
    setFieldErrors({});
    setNotice("");
  };
  const closePanel = useCallback(() => {
    paymentLoadController.current?.abort();
    setPanel(null);
    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return "";
    });
    window.setTimeout(() => focusReturn.current?.focus(), 0);
  }, []);

  const submitAction = async (
    action: () => Promise<unknown>,
    reconcile?: {
      state: Exclude<Reconciliation, null>;
      refresh: () => Promise<void>;
    },
    keepPanelOpen = false,
  ) => {
    setBusy(true);
    setActionError("");
    setFieldErrors({});
    try {
      await action();
      if (!keepPanelOpen) closePanel();
      refresh();
    } catch (caught) {
      setActionError(errorText(caught));
      if (caught instanceof ApiError && caught.status === 422) {
        setFieldErrors(caught.errors);
        if (
          party.type === "vendor" &&
          [
            "taxable_amount",
            "gst_rate",
            "cgst_amount",
            "sgst_amount",
            "igst_amount",
            "cess_amount",
            "place_of_supply",
          ].some((field) => firstError(caught.errors, field))
        ) {
          setUploadTaxDetailsOpen(true);
        }
      }
      if (reconcile && isAmbiguousRequest(caught)) {
        setReconciliation(reconcile.state);
        try {
          await reconcile.refresh();
          setReconciliation(null);
          setActionError(
            "The request outcome was unclear. The document list was refreshed; check its current status before retrying.",
          );
        } catch (refreshError) {
          setActionError(
            `${errorText(caught)} The status refresh also failed: ${errorText(refreshError)}. Refresh the document before retrying.`,
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const refreshBeforeRetry = async () => {
    if (!reconciliation) return;
    setBusy(true);
    setActionError("");
    try {
      if (reconciliation.kind === "upload") {
        await reconcileDocumentList();
      } else {
        await reconcileDocument(reconciliation.documentId);
      }
      setReconciliation(null);
      setActionError(
        "Status refreshed. Check the current document before retrying.",
      );
    } catch (caught) {
      setActionError(
        `The document could not be refreshed: ${errorText(caught)}. Do not retry until its current status can be confirmed.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const selectUploadFile = (file?: File) => {
    setFieldErrors({});
    setUploadFile(null);
    if (!file) return;
    const allowed = ["application/pdf", "image/jpeg", "image/png"];
    if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024) {
      setFieldErrors({
        file: [
          file.size > 10 * 1024 * 1024
            ? "File must be 10 MB or smaller."
            : "Choose a PDF, JPG, or PNG file.",
        ],
      });
      return;
    }
    setUploadFile(file);
  };

  const download = async (document: PartyDocument) => {
    setNotice("");
    try {
      const blob = await api.download(party.id, document.id);
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = document.file_name;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setNotice(errorText(caught));
    }
  };

  const openDetails = async (document: PartyDocument) => {
    setLogs([]);
    openPanel({ kind: "details", document });
    try {
      const current =
        party.type === "vendor"
          ? await api.getDocument(party.id, document.id)
          : document;
      if (party.type === "vendor") {
        setDocuments((rows) =>
          rows.map((row) => (row.id === current.id ? current : row)),
        );
        setPanel({ kind: "details", document: current });
      }
      const result = await api.logs(party.id, document.id);
      setLogs(result);
    } catch (caught) {
      setActionError(errorText(caught));
    }
  };
  const openPayment = (document: PartyDocument) => {
    openPanel({ kind: "payment", document });
    if (party.type !== "vendor") return;
    paymentLoadController.current?.abort();
    const controller = new AbortController();
    paymentLoadController.current = controller;
    setPaymentConfigLoading(true);
    setPaymentConfigError("");
    setPaymentMethods([]);
    setPaymentAccounts([]);
    void getPaymentDataSource()
      .then(async (source) =>
        Promise.all([
          source.paymentMethods(companyId, controller.signal),
          source.depositAccounts(companyId, controller.signal),
        ]),
      )
      .then(([methods, accounts]) => {
        if (controller.signal.aborted) return;
        const method =
          methods.find((item) => item.value === "bank_transfer") ?? methods[0];
        const configuredAccountId =
          method?.deposit_account_id ?? method?.deposit_account?.id;
        const account =
          accounts.find(
            (item) => String(item.id) === String(configuredAccountId),
          ) ?? (accounts.length === 1 ? accounts[0] : undefined);
        setPaymentMethods(methods);
        setPaymentAccounts(accounts);
        setSelectedPaymentMethod(method?.value ?? "");
        setSelectedPaymentAccount(account ? String(account.id) : "");
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setPaymentConfigError(errorText(caught));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPaymentConfigLoading(false);
      });
  };
  const openEnter = (document: PartyDocument) => {
    setEntryDate(document.invoice_date ?? "");
    setEntryTerms(paymentTerms(document));
    openPanel({ kind: "enter", document });
  };

  const partyDirection =
    (summary?.party_type ?? party.type) === "vendor" ? "Payable" : "Receivable";
  const getDocPermission = (document: PartyDocument) => {
    const actions = {
      enter:
        document.type === "bill" &&
        document.category !== "kyc" &&
        document.status === "not_entered" &&
        (party.type !== "vendor" || document.approval_status !== "pending") &&
        canEnter,
      edit: document.status === "not_entered" && canEdit,
      delete: document.status === "not_entered" && canEdit,
      dispute:
        ["not_entered", "entered", "partially_paid"].includes(
          document.status,
        ) && canDispute,
      payment:
        ["entered", "partially_paid"].includes(document.status) &&
        canPay &&
        (party.type !== "vendor" ||
          (document.approval_status !== "pending" &&
            hasOutstandingBalance(document.balance) &&
            linkedBillChecks[document.id]?.status === "issued")),
      cancel:
        ["entered", "partially_paid"].includes(document.status) &&
        canCancel &&
        !document.linked_bill_id &&
        !document.linked_invoice_id,
    };
    return actions;
  };

  return (
    <section
      className="panel party-documents-card"
      aria-labelledby="party-documents-title"
    >
      <header className="party-documents-card-header">
        <div>
          <h2 id="party-documents-title">Documents &amp; pending payments</h2>
          <p>
            Track received documents, bills, agreements, and pending balances.
          </p>
        </div>
        {canUpload ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setUploadFile(null);
              setUploadedVendorBill(null);
              setUploadTaxDetailsOpen(false);
              setUploadType(party.type === "vendor" ? "bill" : "invoice");
              setReceivedDate(today);
              openPanel({ kind: "upload" });
            }}
          >
            <span aria-hidden="true">+</span> Upload document
          </button>
        ) : null}
      </header>

      {notice ? (
        <p className="party-documents-notice" role="status">
          {notice}
        </p>
      ) : null}

      {summaryLoading && !summary ? (
        <div
          className="party-documents-summary-skeleton"
          aria-label="Loading pending summary"
          role="status"
        >
          {Array.from({ length: 4 }, (_, index) => (
            <span className="party-documents-skeleton" key={index} />
          ))}
        </div>
      ) : summary ? (
        <>
          <div className="party-documents-summary">
            <article className="party-documents-metric">
              <span>Official outstanding {partyDirection.toLowerCase()}</span>
              <strong>{rupees(summary.official_outstanding)}</strong>
              <small>Entered in the books</small>
            </article>
            <article className="party-documents-metric">
              <span>Overdue {partyDirection.toLowerCase()}</span>
              <strong>{rupees(summary.overdue.amount)}</strong>
              <small>
                {summary.overdue.count}{" "}
                {summary.overdue.count === 1 ? "document" : "documents"}
              </small>
            </article>
            <article className="party-documents-metric">
              <span>Due in 7 days</span>
              <strong>{rupees(summary.due_in_7_days.amount)}</strong>
              <small>
                {summary.due_in_7_days.count}{" "}
                {summary.due_in_7_days.count === 1 ? "document" : "documents"}
              </small>
            </article>
            <article className="party-documents-metric is-awaiting">
              <span>
                Awaiting entry <em>Not yet in books</em>
              </span>
              <strong>{summary.awaiting_entry.count} documents</strong>
              <small>
                {rupees(summary.awaiting_entry.total)} · oldest{" "}
                {summary.awaiting_entry.oldest_days ?? "—"} days
              </small>
            </article>
          </div>
          {summary.agreements_expiring_soon.length > 0 ? (
            <aside className="party-documents-expiry" role="status">
              <strong>Agreements expiring soon</strong>
              <span>
                {summary.agreements_expiring_soon
                  .map(
                    (agreement) =>
                      `${agreement.title} (${dateLabel(agreement.end_date)})`,
                  )
                  .join(" · ")}
              </span>
            </aside>
          ) : null}
        </>
      ) : null}

      {loadError || summaryError ? (
        <div className="party-documents-load-error" role="alert">
          <span>
            Documents and pending payments could not be loaded:{" "}
            {loadError || summaryError}
          </span>
          <button
            type="button"
            className="secondary-button"
            onClick={retryLoad}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div
            className="party-documents-filters"
            aria-label="Document filters"
          >
            <label>
              Status
              <select
                value={filters.status}
                onChange={(event) => {
                  setPage(1);
                  setFilters((current) => ({
                    ...current,
                    status: event.target.value as DocumentFilters["status"],
                  }));
                }}
              >
                <option value="">All statuses</option>
                {Object.entries(statusNames).map(([value, name]) => (
                  <option value={value} key={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select
                value={filters.type}
                onChange={(event) => {
                  setPage(1);
                  setFilters((current) => ({
                    ...current,
                    type: event.target.value as DocumentFilters["type"],
                  }));
                }}
              >
                <option value="">All types</option>
                {documentTypes.map((type) => (
                  <option value={type} key={type}>
                    {typeNames[type]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Received from
              <input
                aria-label="Received from"
                type="date"
                value={filters.date_from}
                onChange={(event) => {
                  setPage(1);
                  setFilters((current) => ({
                    ...current,
                    date_from: event.target.value,
                  }));
                }}
              />
            </label>
            <label>
              Received to
              <input
                aria-label="Received to"
                type="date"
                value={filters.date_to}
                onChange={(event) => {
                  setPage(1);
                  setFilters((current) => ({
                    ...current,
                    date_to: event.target.value,
                  }));
                }}
              />
            </label>
          </div>

          {loading ? (
            <p className="party-detail-note" role="status">
              Loading documents…
            </p>
          ) : documents.length === 0 ? (
            <div className="party-documents-empty">
              <strong>No documents yet. Upload the first bill.</strong>
            </div>
          ) : (
            <>
              <div className="table-scroll party-documents-table-scroll">
                <table className="masters-table party-documents-table">
                  <caption>
                    Documents and pending payments for {party.display_name}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Document</th>
                      <th scope="col">Invoice details</th>
                      <th scope="col">Amounts</th>
                      <th scope="col">Received on</th>
                      <th scope="col">Waiting / delay</th>
                      <th scope="col">Due date</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((document) => {
                      const rowActions = getDocPermission(document);
                      const waiting = document.status === "not_entered";
                      const rowClass = waiting
                        ? (document.waiting_days ?? 0) >= 5
                          ? "is-waiting-critical"
                          : (document.waiting_days ?? 0) >= 2
                            ? "is-waiting"
                            : ""
                        : "";
                      return (
                        <tr key={document.id} className={rowClass}>
                          <td className="party-document-file-cell">
                            <button
                              className="party-document-file"
                              type="button"
                              onClick={() => void download(document)}
                            >
                              <span
                                className="party-document-file-icon"
                                aria-label={isPdf(document) ? "PDF" : "Image"}
                              >
                                {isPdf(document) ? "PDF" : "IMG"}
                              </span>
                              <span className="party-document-file-name">
                                {document.file_name}
                              </span>
                            </button>
                            <span className="party-document-type-label">
                              {document.category === "kyc"
                                ? `KYC · ${document.kyc_type ?? "Document"}`
                                : (typeNames[document.type] ?? document.type)}
                            </span>
                          </td>
                          <td className="party-document-invoice-cell">
                            <strong>{document.invoice_no ?? "—"}</strong>
                            <span>
                              Invoice date {dateLabel(document.invoice_date)}
                            </span>
                            {document.journal_voucher_number ? (
                              <span className="party-document-reserved-jv">
                                Reserved JV{" "}
                                <strong>
                                  {document.journal_voucher_number}
                                </strong>
                              </span>
                            ) : null}
                          </td>
                          <td className="party-document-amounts">
                            <div>
                              <span>Amount</span>
                              <strong>{rupees(document.amount)}</strong>
                            </div>
                            <div>
                              <span>Paid</span>
                              <span>{rupees(document.paid_amount)}</span>
                            </div>
                            <div>
                              <span>Balance</span>
                              <strong>{rupees(document.balance)}</strong>
                            </div>
                          </td>
                          <td>{dateLabel(document.received_on)}</td>
                          <td className="party-document-delay-cell">
                            {waiting ? (
                              <span className="party-document-waiting">
                                Waiting {document.waiting_days ?? 0}{" "}
                                {document.waiting_days === 1 ? "day" : "days"}
                              </span>
                            ) : (
                              (document.delay_note ?? "—")
                            )}
                          </td>
                          <td>
                            <span
                              className={
                                document.is_overdue
                                  ? "party-document-overdue-date"
                                  : ""
                              }
                            >
                              {dateLabel(document.due_date)}
                            </span>
                            {document.is_overdue && document.aging_bucket ? (
                              <span className="party-document-aging">
                                {document.aging_bucket}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <div className="party-document-table-status">
                              <span
                                className={`party-document-status is-${document.status}`}
                              >
                                {statusNames[document.status]}
                              </span>
                              {document.approval_status === "pending" ? (
                                <span className="party-document-approval">
                                  Pending approval
                                </span>
                              ) : null}
                              {linkedBillChecks[document.id]?.status ? (
                                <span className="party-document-approval">
                                  Linked bill:{" "}
                                  {linkedBillChecks[document.id]?.status}
                                </span>
                              ) : null}
                              {document.needs_tax_review ? (
                                <span className="party-document-tax-review">
                                  Add tax details
                                </span>
                              ) : null}
                              {linkedBillChecks[document.id]?.error ? (
                                <span className="party-document-tax-review">
                                  Could not verify linked bill status
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <div className="party-document-actions">
                              <button
                                type="button"
                                onClick={() =>
                                  openPanel({ kind: "view", document })
                                }
                              >
                                View doc
                              </button>
                              <button
                                type="button"
                                onClick={() => void openDetails(document)}
                              >
                                View details
                              </button>
                              {document.linked_invoice_id &&
                              party.type !== "vendor" &&
                              canViewSales ? (
                                <Link
                                  to={`/invoices/${encodeURIComponent(String(document.linked_invoice_id))}`}
                                >
                                  Open invoice
                                </Link>
                              ) : null}
                              {rowActions.enter ? (
                                <button
                                  type="button"
                                  onClick={() => openEnter(document)}
                                >
                                  Enter bill
                                </button>
                              ) : null}
                              {rowActions.edit ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPanel({ kind: "edit", document })
                                  }
                                >
                                  Edit
                                </button>
                              ) : null}
                              {rowActions.delete ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPanel({ kind: "delete", document })
                                  }
                                >
                                  Delete
                                </button>
                              ) : null}
                              {rowActions.payment ? (
                                <button
                                  type="button"
                                  onClick={() => openPayment(document)}
                                >
                                  Record payment
                                </button>
                              ) : null}
                              {rowActions.dispute ? (
                                <button
                                  type="button"
                                  className="danger-button"
                                  onClick={() =>
                                    openPanel({
                                      kind: "reason",
                                      document,
                                      action: "dispute",
                                    })
                                  }
                                >
                                  Dispute
                                </button>
                              ) : null}
                              {rowActions.cancel ? (
                                <button
                                  type="button"
                                  className="cancel-button"
                                  onClick={() =>
                                    openPanel({
                                      kind: "reason",
                                      document,
                                      action: "cancel",
                                    })
                                  }
                                >
                                  Cancel
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => void download(document)}
                              >
                                Download
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <FinancePagination
                page={page}
                pageSize={pageSize}
                itemCount={documents.length}
                itemLabel="documents"
                itemLabelSingular="document"
                canPrevious={page > 1}
                canNext={page < lastPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                onPrevious={() => setPage((value) => Math.max(1, value - 1))}
                onNext={() => setPage((value) => Math.min(lastPage, value + 1))}
              />
            </>
          )}
        </>
      )}

      {panel?.kind === "upload" ? (
        <FocusPanel
          title={uploadedVendorBill ? "Bill uploaded" : "Upload document"}
          className="party-documents-drawer"
          onClose={closePanel}
        >
          <form
            className={
              party.type === "vendor"
                ? "party-documents-form party-document-upload-vendor-form"
                : "party-documents-form"
            }
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const form = event.currentTarget;
              let data = new FormData(form);
              if (!uploadFile) {
                setFieldErrors({ file: ["Choose a document to upload."] });
                return;
              }
              const received = receivedDate;
              if (party.type !== "vendor" && received > today) {
                setFieldErrors({
                  received_on: ["Received date cannot be in the future."],
                });
                return;
              }
              if (
                party.type !== "vendor" &&
                received < today &&
                !String(data.get("backdating_reason") ?? "").trim()
              ) {
                setFieldErrors({
                  backdating_reason: ["Reason is required when backdating."],
                });
                return;
              }
              if (party.type === "vendor") {
                const vendorBill = new FormData();
                vendorBill.set("type", "bill");
                vendorBill.set("title", String(data.get("title") ?? ""));
                for (const field of [
                  "invoice_no",
                  "invoice_date",
                  "amount",
                  "taxable_amount",
                  "gst_rate",
                  "cgst_amount",
                  "sgst_amount",
                  "igst_amount",
                  "cess_amount",
                  "place_of_supply",
                ]) {
                  const value = String(data.get(field) ?? "").trim();
                  if (value) vendorBill.set(field, value);
                }
                data = vendorBill;
              }
              data.set("file", uploadFile);
              void submitAction(
                async () => {
                  const uploaded = await api.upload(party.id, data);
                  if (party.type === "vendor" && uploadType === "bill") {
                    setUploadedVendorBill(uploaded);
                  }
                  return uploaded.document;
                },
                party.type === "vendor"
                  ? {
                      state: { kind: "upload" },
                      refresh: reconcileDocumentList,
                    }
                  : undefined,
                party.type === "vendor" && uploadType === "bill",
              );
            }}
          >
            {uploadedVendorBill && party.type === "vendor" ? (
              <div className="party-document-upload-success">
                <p role="status">
                  {uploadedVendorBill.responseStatus === 202
                    ? "The bill upload is pending approval."
                    : uploadedVendorBill.document.status === "not_entered"
                      ? "Bill uploaded. The reserved JV number was saved by the server."
                      : `Bill status: ${statusNames[uploadedVendorBill.document.status]}.`}
                </p>
                <p>
                  {uploadedVendorBill.document.title} ·{" "}
                  {uploadedVendorBill.document.file_name} · ID{" "}
                  {uploadedVendorBill.document.id}
                </p>
                {uploadedVendorBill.document.needs_tax_review ? (
                  <p role="status">
                    Tax details need review before bill entry.
                  </p>
                ) : null}
                {uploadedVendorBill.document.journal_voucher_number ? (
                  <label>
                    Reserved JV number
                    <input
                      type="text"
                      value={uploadedVendorBill.document.journal_voucher_number}
                      readOnly
                    />
                  </label>
                ) : (
                  <p className="party-documents-form-error" role="alert">
                    The upload response did not include a reserved JV number.
                    Refresh the document list before proceeding.
                  </p>
                )}
                <div className="party-documents-panel-actions">
                  {uploadedVendorBill.responseStatus !== 202 &&
                  uploadedVendorBill.document.status === "not_entered" &&
                  uploadedVendorBill.document.journal_voucher_number ? (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => openEnter(uploadedVendorBill.document)}
                    >
                      Enter bill
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={closePanel}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div
                  className="party-document-dropzone"
                  onDragOver={(event: DragEvent<HTMLDivElement>) =>
                    event.preventDefault()
                  }
                  onDrop={(event: DragEvent<HTMLDivElement>) => {
                    event.preventDefault();
                    selectUploadFile(event.dataTransfer.files[0]);
                  }}
                >
                  <label htmlFor="party-document-file">
                    File (PDF, JPG, PNG; max 10 MB)
                  </label>
                  <input
                    id="party-document-file"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                    onChange={(event) =>
                      selectUploadFile(event.target.files?.[0])
                    }
                  />
                  <span>
                    {uploadFile?.name ?? "Drag a file here or choose a file"}
                  </span>
                  {firstError(fieldErrors, "file") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "file")}
                    </small>
                  ) : null}
                </div>
                {party.type === "vendor" ? (
                  <label>
                    Type
                    <select value="bill" disabled>
                      <option value="bill">Bill</option>
                    </select>
                    <input name="type" type="hidden" value="bill" />
                  </label>
                ) : (
                  <label>
                    Type
                    <select
                      name="type"
                      required
                      value={uploadType}
                      onChange={(event) =>
                        setUploadType(event.target.value as PartyDocumentType)
                      }
                    >
                      {documentTypes.map((type) => (
                        <option key={type} value={type}>
                          {typeNames[type]}
                        </option>
                      ))}
                    </select>
                    {firstError(fieldErrors, "type") ? (
                      <small role="alert">
                        {firstError(fieldErrors, "type")}
                      </small>
                    ) : null}
                  </label>
                )}
                <label>
                  Title
                  <input name="title" required />
                  {firstError(fieldErrors, "title") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "title")}
                    </small>
                  ) : null}
                </label>
                <label>
                  Invoice no.
                  <input name="invoice_no" />
                  {firstError(fieldErrors, "invoice_no") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "invoice_no")}
                    </small>
                  ) : null}
                </label>
                <label>
                  Invoice date (recommended; reused during bill entry)
                  <input name="invoice_date" type="date" />
                  {firstError(fieldErrors, "invoice_date") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "invoice_date")}
                    </small>
                  ) : null}
                </label>
                {party.type === "vendor" ? (
                  <>
                    <label>
                      Gross invoice total (optional)
                      <input name="amount" type="text" inputMode="decimal" />
                      {firstError(fieldErrors, "amount") ? (
                        <small role="alert">
                          {firstError(fieldErrors, "amount")}
                        </small>
                      ) : null}
                    </label>
                    <details
                      className="party-document-tax-details"
                      open={uploadTaxDetailsOpen}
                      onToggle={(event) =>
                        setUploadTaxDetailsOpen(event.currentTarget.open)
                      }
                    >
                      <summary>Tax details (optional)</summary>
                      <fieldset className="party-document-gst-fields">
                        <legend>GST amounts</legend>
                        <label>
                          Taxable amount
                          <input
                            name="taxable_amount"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "taxable_amount") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "taxable_amount")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          GST rate
                          <input
                            name="gst_rate"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "gst_rate") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "gst_rate")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          CGST amount
                          <input
                            name="cgst_amount"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "cgst_amount") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "cgst_amount")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          SGST amount
                          <input
                            name="sgst_amount"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "sgst_amount") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "sgst_amount")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          IGST amount
                          <input
                            name="igst_amount"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "igst_amount") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "igst_amount")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          Cess amount
                          <input
                            name="cess_amount"
                            type="text"
                            inputMode="decimal"
                          />
                          {firstError(fieldErrors, "cess_amount") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "cess_amount")}
                            </small>
                          ) : null}
                        </label>
                        <label>
                          Place of supply
                          <input name="place_of_supply" />
                          {firstError(fieldErrors, "place_of_supply") ? (
                            <small role="alert">
                              {firstError(fieldErrors, "place_of_supply")}
                            </small>
                          ) : null}
                        </label>
                      </fieldset>
                    </details>
                  </>
                ) : (
                  <>
                    <label>
                      Amount (optional)
                      <input name="amount" type="number" min="0" step="0.01" />
                      {firstError(fieldErrors, "amount") ? (
                        <small role="alert">
                          {firstError(fieldErrors, "amount")}
                        </small>
                      ) : null}
                    </label>
                    <label>
                      Received date
                      <input
                        name="received_on"
                        type="date"
                        required
                        max={today}
                        value={receivedDate}
                        onChange={(event) =>
                          setReceivedDate(event.target.value)
                        }
                      />
                      {firstError(fieldErrors, "received_on") ? (
                        <small role="alert">
                          {firstError(fieldErrors, "received_on")}
                        </small>
                      ) : null}
                    </label>
                    {receivedDate < today ? (
                      <label>
                        Reason for backdating
                        <input name="backdating_reason" required />
                        {firstError(fieldErrors, "backdating_reason") ? (
                          <small role="alert">
                            {firstError(fieldErrors, "backdating_reason")}
                          </small>
                        ) : null}
                      </label>
                    ) : null}
                  </>
                )}
                {party.type !== "vendor" && uploadType === "agreement" ? (
                  <AgreementFields errors={fieldErrors} />
                ) : null}
                {actionError ? (
                  <p className="party-documents-form-error" role="alert">
                    {actionError}
                  </p>
                ) : null}
                {reconciliation?.kind === "upload" ? (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => void refreshBeforeRetry()}
                  >
                    Refresh documents before retrying
                  </button>
                ) : null}
                <div className="party-documents-panel-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={closePanel}
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={busy || reconciliation?.kind === "upload"}
                  >
                    {busy ? "Uploading…" : "Upload document"}
                  </button>
                </div>
              </>
            )}
          </form>
        </FocusPanel>
      ) : null}

      {panel?.kind === "enter" ? (
        <FocusPanel
          title="Enter bill"
          className="party-documents-drawer party-documents-enter-drawer"
          onClose={closePanel}
        >
          <form
            className="party-documents-form party-documents-enter-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const input: PartyDocumentInput = {
                invoice_no: String(data.get("invoice_no") ?? ""),
                invoice_date: String(data.get("invoice_date") ?? ""),
                amount: String(data.get("amount") ?? ""),
              };
              if (party.type === "both") {
                input.accounting_direction = String(
                  data.get("accounting_direction") ?? "",
                );
              }
              const taxableAmount = String(
                data.get("taxable_amount") ?? "",
              ).trim();
              const gstRate = String(data.get("gst_rate") ?? "").trim();
              if (gstRate && !taxableAmount) {
                setFieldErrors({
                  taxable_amount: [
                    "Taxable amount is required when a GST rate is provided.",
                  ],
                });
                return;
              }
              const gstFields = [
                "taxable_amount",
                "gst_rate",
                "cgst_amount",
                "sgst_amount",
                "igst_amount",
                "cess_amount",
              ];
              let hasGstDetails = false;
              for (const field of gstFields) {
                const value = String(data.get(field) ?? "").trim();
                if (value) {
                  input[field] = value;
                  hasGstDetails = true;
                }
              }
              const placeOfSupply = String(
                data.get("place_of_supply") ?? "",
              ).trim();
              if (hasGstDetails && placeOfSupply) {
                input.place_of_supply = placeOfSupply;
              }
              const terms = String(data.get("payment_terms_days") ?? "");
              if (terms) input.payment_terms_days = Number(terms);
              void submitAction(
                async () => {
                  const result = await api.enter(
                    party.id,
                    panel.document.id,
                    input,
                  );
                  await onAccountingChange?.();
                  if (result.responseStatus === 202) {
                    setNotice(
                      `Pending approval. This bill is not included in totals yet.${result.document.journal_voucher_number ? ` Reserved JV number: ${result.document.journal_voucher_number}.` : ""}`,
                    );
                  } else if (result.document.journal_voucher_number) {
                    setNotice(
                      `Bill entered. JV number: ${result.document.journal_voucher_number}.`,
                    );
                  }
                },
                party.type === "vendor"
                  ? {
                      state: { kind: "enter", documentId: panel.document.id },
                      refresh: () => reconcileDocument(panel.document.id),
                    }
                  : undefined,
              );
            }}
          >
            <div className="party-documents-preview">
              <DocumentPreview
                document={panel.document}
                source={api}
                partyId={party.id}
                url={previewUrl}
                setUrl={setPreviewUrl}
              />
            </div>
            <div className="party-documents-enter-fields">
              {party.type === "vendor" &&
              panel.document.journal_voucher_number ? (
                <p className="party-document-reserved-jv">
                  Reserved JV number{" "}
                  <strong>{panel.document.journal_voucher_number}</strong>
                </p>
              ) : null}
              <p>
                Received date stays unchanged. Entry time is set by the system.
              </p>
              <label>
                Invoice no.{" "}
                <input
                  name="invoice_no"
                  required
                  defaultValue={panel.document.invoice_no ?? ""}
                />
                {firstError(fieldErrors, "invoice_no") ? (
                  <small role="alert">
                    {firstError(fieldErrors, "invoice_no")}
                  </small>
                ) : null}
              </label>
              <label>
                Invoice date{" "}
                <input
                  name="invoice_date"
                  type="date"
                  required
                  value={entryDate}
                  onChange={(event) => setEntryDate(event.target.value)}
                />
                {firstError(fieldErrors, "invoice_date") ? (
                  <small role="alert">
                    {firstError(fieldErrors, "invoice_date")}
                  </small>
                ) : null}
              </label>
              <label>
                {party.type === "vendor" ? "Gross invoice total" : "Amount"}{" "}
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={panel.document.amount ?? ""}
                />
                {firstError(fieldErrors, "amount") ? (
                  <small role="alert">
                    {firstError(fieldErrors, "amount")}
                  </small>
                ) : null}
                {party.type === "vendor" ? (
                  <small>Include tax in the gross invoice total.</small>
                ) : null}
              </label>
              {party.type === "both" ? (
                <label>
                  Accounting direction
                  <select name="accounting_direction" required defaultValue="">
                    <option value="" disabled>
                      Select a direction
                    </option>
                    <option value="sales">Sales</option>
                    <option value="purchase">Purchase</option>
                  </select>
                  {firstError(fieldErrors, "accounting_direction") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "accounting_direction")}
                    </small>
                  ) : null}
                </label>
              ) : null}
              <fieldset className="party-document-gst-fields">
                <legend>GST details (optional)</legend>
                <label>
                  Taxable amount
                  <input
                    name="taxable_amount"
                    type="number"
                    step="any"
                    defaultValue={panel.document.taxable_amount ?? ""}
                  />
                  {firstError(fieldErrors, "taxable_amount") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "taxable_amount")}
                    </small>
                  ) : null}
                </label>
                <label>
                  GST rate
                  <input
                    name="gst_rate"
                    type="number"
                    step="any"
                    defaultValue={panel.document.gst_rate ?? ""}
                  />
                  {firstError(fieldErrors, "gst_rate") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "gst_rate")}
                    </small>
                  ) : null}
                </label>
                <label>
                  CGST amount
                  <input
                    name="cgst_amount"
                    type="number"
                    step="any"
                    defaultValue={panel.document.cgst_amount ?? ""}
                  />
                  {firstError(fieldErrors, "cgst_amount") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "cgst_amount")}
                    </small>
                  ) : null}
                </label>
                <label>
                  SGST amount
                  <input
                    name="sgst_amount"
                    type="number"
                    step="any"
                    defaultValue={panel.document.sgst_amount ?? ""}
                  />
                  {firstError(fieldErrors, "sgst_amount") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "sgst_amount")}
                    </small>
                  ) : null}
                </label>
                <label>
                  IGST amount
                  <input
                    name="igst_amount"
                    type="number"
                    step="any"
                    defaultValue={panel.document.igst_amount ?? ""}
                  />
                  {firstError(fieldErrors, "igst_amount") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "igst_amount")}
                    </small>
                  ) : null}
                </label>
                <label>
                  Cess amount
                  <input
                    name="cess_amount"
                    type="number"
                    step="any"
                    defaultValue={panel.document.cess_amount ?? ""}
                  />
                  {firstError(fieldErrors, "cess_amount") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "cess_amount")}
                    </small>
                  ) : null}
                </label>
                <label>
                  Place of supply
                  <input
                    name="place_of_supply"
                    defaultValue={party.state_code ?? ""}
                  />
                  {firstError(fieldErrors, "place_of_supply") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "place_of_supply")}
                    </small>
                  ) : null}
                </label>
              </fieldset>
              <label>
                Payment terms override (days)
                <input
                  name="payment_terms_days"
                  type="number"
                  min="0"
                  value={entryTerms}
                  onChange={(event) =>
                    setEntryTerms(Number(event.target.value))
                  }
                />
              </label>
              <p className="party-documents-due-preview">
                Due date will be invoice date +{" "}
                <strong>{entryTerms} days</strong> ={" "}
                <strong>{dateLabel(addDays(entryDate, entryTerms))}</strong>
              </p>
              {actionError ? (
                <p className="party-documents-form-error" role="alert">
                  {actionError}
                  {actionError.toLowerCase().includes("duplicate")
                    ? " Check for an existing invoice with this number."
                    : ""}
                </p>
              ) : null}
              {reconciliation?.kind === "enter" &&
              reconciliation.documentId === panel.document.id ? (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void refreshBeforeRetry()}
                >
                  Refresh bill before retrying
                </button>
              ) : null}
              <div className="party-documents-panel-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closePanel}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={
                    busy ||
                    (reconciliation?.kind === "enter" &&
                      reconciliation.documentId === panel.document.id)
                  }
                >
                  {busy ? "Entering…" : "Enter bill"}
                </button>
              </div>
            </div>
          </form>
        </FocusPanel>
      ) : null}

      {panel?.kind === "edit" ? (
        <FocusPanel
          title="Edit document"
          className="party-documents-drawer"
          onClose={closePanel}
        >
          <form
            className="party-documents-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const input: PartyDocumentInput = {
                title: String(data.get("title") ?? ""),
                invoice_no: String(data.get("invoice_no") ?? ""),
                invoice_date: String(data.get("invoice_date") ?? "") || null,
                amount: String(data.get("amount") ?? "") || null,
              };
              void submitAction(() =>
                api.update(party.id, panel.document.id, input),
              );
            }}
          >
            <label>
              Title
              <input
                name="title"
                required
                defaultValue={panel.document.title}
              />
              {firstError(fieldErrors, "title") ? (
                <small role="alert">{firstError(fieldErrors, "title")}</small>
              ) : null}
            </label>
            <label>
              Invoice no.
              <input
                name="invoice_no"
                defaultValue={panel.document.invoice_no ?? ""}
              />
              {firstError(fieldErrors, "invoice_no") ? (
                <small role="alert">
                  {firstError(fieldErrors, "invoice_no")}
                </small>
              ) : null}
            </label>
            <label>
              Invoice date
              <input
                name="invoice_date"
                type="date"
                defaultValue={panel.document.invoice_date ?? ""}
              />
            </label>
            <label>
              Amount
              <input
                name="amount"
                type="number"
                min="0"
                step="0.01"
                defaultValue={panel.document.amount ?? ""}
              />
            </label>
            {actionError ? (
              <p className="party-documents-form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <div className="party-documents-panel-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closePanel}
              >
                Close
              </button>
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </FocusPanel>
      ) : null}

      {panel?.kind === "payment" ? (
        <FocusPanel
          title="Record payment"
          className="party-documents-dialog"
          onClose={closePanel}
        >
          <form
            className="party-documents-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const amount = String(data.get("amount") ?? "").trim();
              if (party.type === "vendor") {
                if (
                  !/^\d+(?:\.\d{1,2})?$/.test(amount) ||
                  !/[1-9]/.test(amount)
                ) {
                  setFieldErrors({
                    amount: ["Enter a payment amount greater than zero."],
                  });
                  return;
                }
                const method = String(data.get("mode") ?? "");
                const accountId = String(data.get("account_id") ?? "");
                if (!paymentMethods.some((item) => item.value === method)) {
                  setFieldErrors({ mode: ["Select a valid payment mode."] });
                  return;
                }
                const account = paymentAccounts.find(
                  (item) => String(item.id) === accountId,
                );
                const numericAccountId = Number(accountId);
                if (
                  !account ||
                  !Number.isSafeInteger(numericAccountId) ||
                  numericAccountId <= 0
                ) {
                  setFieldErrors({
                    account_id: ["Select a valid payment account."],
                  });
                  return;
                }
                const input: PartyDocumentInput = {
                  amount,
                  date: String(data.get("date") ?? today),
                  mode: method,
                  account_id: numericAccountId,
                  reference: String(data.get("reference") ?? ""),
                };
                const payload = JSON.stringify(input);
                const idempotencyKey =
                  paymentIdempotency.current?.documentId ===
                    panel.document.id &&
                  paymentIdempotency.current.payload === payload
                    ? paymentIdempotency.current.key
                    : newIdempotencyKey();
                paymentIdempotency.current = {
                  documentId: panel.document.id,
                  key: idempotencyKey,
                  payload,
                };
                void submitAction(async () => {
                  try {
                    await api.recordPayment(
                      party.id,
                      panel.document.id,
                      input,
                      idempotencyKey,
                    );
                    paymentIdempotency.current = null;
                    await onAccountingChange?.();
                  } catch (caught) {
                    if (!isAmbiguousRequest(caught)) {
                      paymentIdempotency.current = null;
                    }
                    throw caught;
                  }
                });
                return;
              }
              const numericAmount = Number(amount);
              const balance = Number(panel.document.balance ?? 0);
              if (numericAmount <= 0 || numericAmount > balance) {
                setFieldErrors({
                  amount: [
                    "Payment must be greater than zero and cannot exceed the remaining balance.",
                  ],
                });
                return;
              }
              const input: PartyDocumentInput = {
                amount: numericAmount,
                date: String(data.get("date") ?? today),
                mode: String(data.get("mode") ?? ""),
                reference: String(data.get("reference") ?? ""),
              };
              void submitAction(async () => {
                await api.recordPayment(party.id, panel.document.id, input);
                await onAccountingChange?.();
              });
            }}
          >
            <label>
              Amount
              <input
                name="amount"
                type="number"
                min="0.01"
                max={panel.document.balance ?? undefined}
                step="0.01"
                required
                defaultValue={panel.document.balance ?? ""}
              />
              {firstError(fieldErrors, "amount") ? (
                <small role="alert">{firstError(fieldErrors, "amount")}</small>
              ) : null}
            </label>
            <label>
              Date
              <input name="date" type="date" required defaultValue={today} />
              {firstError(fieldErrors, "date") ? (
                <small role="alert">{firstError(fieldErrors, "date")}</small>
              ) : null}
            </label>
            {party.type === "vendor" ? (
              <>
                {paymentConfigLoading ? (
                  <p role="status">Loading payment configuration…</p>
                ) : null}
                {paymentConfigError ? (
                  <p className="party-documents-form-error" role="alert">
                    Payment configuration could not be loaded:{" "}
                    {paymentConfigError}
                  </p>
                ) : null}
                {!paymentConfigLoading &&
                !paymentConfigError &&
                paymentMethods.length === 0 ? (
                  <p className="party-documents-form-error" role="alert">
                    No active payment modes are configured for this company.
                  </p>
                ) : null}
                {!paymentConfigLoading &&
                !paymentConfigError &&
                paymentAccounts.length === 0 ? (
                  <p className="party-documents-form-error" role="alert">
                    No active payment accounts are configured for this company.
                  </p>
                ) : null}
                <label>
                  Mode
                  <select
                    name="mode"
                    required
                    value={selectedPaymentMethod}
                    onChange={(event) => {
                      const method = paymentMethods.find(
                        (item) => item.value === event.target.value,
                      );
                      const configuredAccountId =
                        method?.deposit_account_id ??
                        method?.deposit_account?.id;
                      const configuredAccount = paymentAccounts.find(
                        (item) =>
                          String(item.id) === String(configuredAccountId),
                      );
                      setSelectedPaymentMethod(event.target.value);
                      setSelectedPaymentAccount(
                        configuredAccount
                          ? String(configuredAccount.id)
                          : paymentAccounts.some(
                                (item) =>
                                  String(item.id) === selectedPaymentAccount,
                              )
                            ? selectedPaymentAccount
                            : "",
                      );
                    }}
                    disabled={
                      paymentConfigLoading || paymentMethods.length === 0
                    }
                  >
                    {paymentMethods.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label ??
                          method.name ??
                          method.display_name ??
                          method.value}
                      </option>
                    ))}
                  </select>
                  {firstError(fieldErrors, "mode") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "mode")}
                    </small>
                  ) : null}
                </label>
                <label>
                  Account
                  <select
                    name="account_id"
                    required
                    value={selectedPaymentAccount}
                    onChange={(event) =>
                      setSelectedPaymentAccount(event.target.value)
                    }
                    disabled={
                      paymentConfigLoading || paymentAccounts.length === 0
                    }
                  >
                    <option value="">Select an account</option>
                    {paymentAccounts.map((account) => (
                      <option key={account.id} value={String(account.id)}>
                        {account.name}
                        {account.code ? ` (${account.code})` : ""}
                      </option>
                    ))}
                  </select>
                  {firstError(fieldErrors, "account_id") ? (
                    <small role="alert">
                      {firstError(fieldErrors, "account_id")}
                    </small>
                  ) : null}
                </label>
              </>
            ) : (
              <label>
                Mode
                <select name="mode" required defaultValue="bank_transfer">
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </label>
            )}
            <label>
              Reference
              <input name="reference" />
              {firstError(fieldErrors, "reference") ? (
                <small role="alert">
                  {firstError(fieldErrors, "reference")}
                </small>
              ) : null}
            </label>
            <p className="party-documents-payment-hint">
              Balance: {rupees(panel.document.balance)}. A smaller amount
              records a partial payment; paying the full balance marks this
              document paid.
            </p>
            {actionError ? (
              <p className="party-documents-form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <div className="party-documents-panel-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closePanel}
              >
                Close
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={
                  busy ||
                  (party.type === "vendor" &&
                    (paymentConfigLoading ||
                      Boolean(paymentConfigError) ||
                      paymentMethods.length === 0 ||
                      paymentAccounts.length === 0))
                }
              >
                {busy ? "Recording…" : "Record payment"}
              </button>
            </div>
          </form>
        </FocusPanel>
      ) : null}

      {panel?.kind === "reason" ? (
        <FocusPanel
          title={
            panel.action === "cancel" ? "Cancel document" : "Dispute document"
          }
          className="party-documents-dialog"
          onClose={closePanel}
        >
          <form
            className="party-documents-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const reason =
                new FormData(event.currentTarget)
                  .get("reason")
                  ?.toString()
                  .trim() ?? "";
              if (!reason) {
                setFieldErrors({ reason: ["A reason is required."] });
                return;
              }
              const action = panel.action === "cancel" ? "cancel" : "dispute";
              void submitAction(() =>
                api[action](party.id, panel.document.id, reason),
              );
            }}
          >
            <p>
              Provide a reason before confirming this{" "}
              {panel.action === "cancel" ? "cancellation" : "dispute"}.
            </p>
            <label>
              Reason
              <textarea name="reason" required rows={4} />
              {firstError(fieldErrors, "reason") ? (
                <small role="alert">{firstError(fieldErrors, "reason")}</small>
              ) : null}
            </label>
            {actionError ? (
              <p className="party-documents-form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <div className="party-documents-panel-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closePanel}
              >
                Keep document
              </button>
              <button type="submit" className="danger-button" disabled={busy}>
                {busy ? "Submitting…" : `Confirm ${panel.action}`}
              </button>
            </div>
          </form>
        </FocusPanel>
      ) : null}

      {panel?.kind === "delete" ? (
        <FocusPanel
          title="Delete document?"
          className="party-documents-dialog"
          onClose={closePanel}
        >
          <div className="party-documents-form">
            <p>
              This permanently removes “{panel.document.title}”. This is only
              allowed before the document is entered.
            </p>
            {actionError ? (
              <p className="party-documents-form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <div className="party-documents-panel-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closePanel}
              >
                Keep document
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={busy}
                onClick={() =>
                  void submitAction(() =>
                    api.remove(party.id, panel.document.id),
                  )
                }
              >
                {busy ? "Deleting…" : "Delete document"}
              </button>
            </div>
          </div>
        </FocusPanel>
      ) : null}

      {panel?.kind === "details" ? (
        <FocusPanel
          title={panel.document.title}
          className="party-documents-drawer"
          onClose={closePanel}
        >
          <div className="party-documents-detail-body">
            <dl>
              <dt>Type</dt>
              <dd>{typeNames[panel.document.type] ?? panel.document.type}</dd>
              <dt>File</dt>
              <dd>{panel.document.file_name}</dd>
              <dt>Invoice no.</dt>
              <dd>{panel.document.invoice_no ?? "—"}</dd>
              <dt>Invoice date</dt>
              <dd>{dateLabel(panel.document.invoice_date)}</dd>
              {panel.document.journal_voucher_number ? (
                <>
                  <dt>Reserved JV number</dt>
                  <dd>{panel.document.journal_voucher_number}</dd>
                </>
              ) : null}
              <dt>Amount</dt>
              <dd>{rupees(panel.document.amount)}</dd>
              <dt>Paid</dt>
              <dd>{rupees(panel.document.paid_amount)}</dd>
              <dt>Balance</dt>
              <dd>{rupees(panel.document.balance)}</dd>
              <dt>Received on</dt>
              <dd>{dateLabel(panel.document.received_on)}</dd>
              <dt>Due date</dt>
              <dd>{dateLabel(panel.document.due_date)}</dd>
              <dt>Status</dt>
              <dd>{statusNames[panel.document.status]}</dd>
            </dl>
            {panel.document.delay_note ? (
              <p className="party-documents-delay-summary">
                {panel.document.delay_note}
              </p>
            ) : null}
            <h3>Timeline</h3>
            {actionError ? (
              <p className="party-documents-form-error" role="alert">
                {actionError}
              </p>
            ) : logs.length === 0 ? (
              <p className="party-detail-note">No activity log entries.</p>
            ) : (
              <ol className="party-documents-timeline">
                {logs.map((entry, index) => (
                  <li key={entry.id ?? `${entry.when}-${index}`}>
                    <strong>{entry.what ?? "Updated"}</strong>
                    <span>
                      {entry.who ?? "System"} · {dateLabel(entry.when)}
                    </span>
                    {entry.old_value !== undefined ||
                    entry.new_value !== undefined ? (
                      <small>
                        {String(entry.old_value ?? "—")} →{" "}
                        {String(entry.new_value ?? "—")}
                      </small>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
            <button
              type="button"
              className="secondary-button"
              onClick={() => void download(panel.document)}
            >
              Download
            </button>
          </div>
        </FocusPanel>
      ) : null}

      {panel?.kind === "view" ? (
        <FocusPanel
          title={panel.document.file_name}
          className="party-documents-drawer party-documents-view-drawer"
          onClose={closePanel}
        >
          <div className="party-documents-view-body">
            <div className="party-documents-preview party-documents-view-preview">
              <DocumentPreview
                document={panel.document}
                source={api}
                partyId={party.id}
                url={previewUrl}
                setUrl={setPreviewUrl}
              />
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void download(panel.document)}
            >
              Download
            </button>
          </div>
        </FocusPanel>
      ) : null}
    </section>
  );
}

function AgreementFields({ errors }: { errors: FieldErrors }) {
  return (
    <fieldset className="party-document-agreement-fields">
      <legend>Agreement details (for agreement type)</legend>
      <label>
        Start date
        <input name="start_date" type="date" />
        {firstError(errors, "start_date") ? (
          <small role="alert">{firstError(errors, "start_date")}</small>
        ) : null}
      </label>
      <label>
        End date
        <input name="end_date" type="date" />
        {firstError(errors, "end_date") ? (
          <small role="alert">{firstError(errors, "end_date")}</small>
        ) : null}
      </label>
      <label>
        Payment terms (days)
        <input name="payment_terms_days" type="number" min="0" />
        {firstError(errors, "payment_terms_days") ? (
          <small role="alert">{firstError(errors, "payment_terms_days")}</small>
        ) : null}
      </label>
    </fieldset>
  );
}

function DocumentPreview({
  document,
  source,
  partyId,
  url,
  setUrl,
}: {
  document: PartyDocument;
  source: PartyDocumentsDataSource;
  partyId: string;
  url: string;
  setUrl: (url: string) => void;
}) {
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void source
      .download(partyId, document.id)
      .then((blob) => {
        if (active) setUrl(URL.createObjectURL(blob));
      })
      .catch((caught: unknown) => {
        if (active) setError(errorText(caught));
      });
    return () => {
      active = false;
    };
  }, [document.id, partyId, setUrl, source]);
  if (error) return <p role="alert">{error}</p>;
  if (!url) return <p role="status">Loading document preview…</p>;
  return isPdf(document) ? (
    <iframe title={`Preview of ${document.file_name}`} src={url} />
  ) : (
    <img src={url} alt={`Preview of ${document.file_name}`} />
  );
}
