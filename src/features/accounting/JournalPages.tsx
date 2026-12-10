import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import { compareMoney, formatIndianRupees } from "../../shared/lib/money";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { can, type Permission } from "../../shared/permissions";
import { FinancePagination } from "../../shared/components/FinancePagination";
import {
  getCompanySettingsDataSource,
  type CompanyProfile,
  type CompanySellerSettings,
} from "../admin/companySettingsDataSource";
import { getPartyDataSource } from "../masters/partyDataSource";
import type { Party } from "../masters/types";
import {
  getPaymentDataSource,
  type PaymentMethod,
} from "../payments/paymentDataSource";
import {
  calculateJournalTotals,
  createEmptyJournalDraft,
  datePart,
  formatJournalDate,
  journalDateInYear,
  journalToDraft,
  newJournalLine,
  parseMoneyToMinorUnits,
  toJournalCreateInput,
  toJournalUpdateInput,
  validateJournalDraft,
  type JournalDraft,
  type JournalLineDraft,
} from "./journalLogic";
import {
  getJournalDataSource,
  type JournalDataSource,
  type JournalListParams,
  type JournalPage,
  type JournalPostResult,
} from "./journalDataSource";
import {
  isGeneratedPdfDocument,
  journalDocumentFileError,
} from "./journalDocuments";
import {
  buildJournalVoucherPdfHtml,
  downloadFrontendPdf,
  generateFrontendPdfBlob,
  pdfFilename,
  printHtmlDocument,
} from "../sales/frontendPdf";
import { downloadSavedDocument, uploadGeneratedPdf } from "../sales/pdfUpload";
import type {
  JournalAccount,
  JournalApproval,
  JournalDetail,
  JournalEntry,
  JournalFinancialYear,
} from "./journalSchemas";
import "./journal-vouchers.css";

type Props = {
  companyId: string;
  companyNames?: string[];
  permissions: Permission[];
};

const EMPTY_COMPANY_NAMES: string[] = [];
const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank transfer",
  cash: "Cash",
  cheque: "Cheque",
  credit_card: "Credit card",
  other: "Other",
  upi: "UPI",
};

function paymentMethodLabel(method: PaymentMethod): string {
  return (
    method.label?.trim() ||
    method.name?.trim() ||
    method.display_name?.trim() ||
    PAYMENT_METHOD_LABELS[method.value] ||
    method.value
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function storedPaymentMethodLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    PAYMENT_METHOD_LABELS[value] ??
    value
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

type PageError = {
  message: string;
  requestId?: string;
  status?: number;
};

type RetryState = {
  remaining: number;
  start(seconds: number): void;
};

function useRetryCountdown(): RetryState {
  const [remaining, setRemaining] = useState(0);
  const start = useCallback((seconds: number) => {
    setRemaining(Math.max(0, Math.ceil(seconds)));
  }, []);
  useEffect(() => {
    if (remaining <= 0) return undefined;
    const timer = window.setTimeout(
      () => setRemaining((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [remaining]);
  return useMemo(() => ({ remaining, start }), [remaining, start]);
}

function useJournalSource() {
  const [source, setSource] = useState<JournalDataSource | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void getJournalDataSource()
      .then((loaded) => {
        if (active) setSource(loaded);
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught));
      });
    return () => {
      active = false;
    };
  }, []);
  return { source, error };
}

function errorMessage(error: unknown): string {
  return getApiErrorMessage(error, "The request could not be completed.");
}

function pageError(error: unknown): PageError {
  if (error instanceof ApiError) {
    return {
      message: getApiErrorMessage(error),
      requestId: error.requestId,
      status: error.status,
    };
  }
  return { message: errorMessage(error) };
}

function pageErrorText(error: PageError): string {
  const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
  return requestId && !error.message.includes(requestId.trim())
    ? `${error.message}${requestId}`
    : error.message;
}

function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(
    Object.entries(error.errors).map(([field, messages]) => [
      field,
      field.endsWith(".account_id")
        ? "Review the company or party selection for this line."
        : (messages[0] ?? "The value is invalid."),
    ]),
  );
}

function fullDateTime(value?: string | null): string {
  if (!value) return "—";
  return formatFinanceDateTime(value) ?? "—";
}

/* Display-only helpers (new design) */
function isZeroAmount(value: unknown): boolean {
  return Number.parseFloat(String(value ?? "")) === 0;
}

function splitDateTime(value?: string | null): { date: string; time: string } {
  const full = fullDateTime(value);
  if (full === "—") return { date: "—", time: "" };
  const [date, ...rest] = full.split(",");
  return { date: date.trim(), time: rest.join(",").trim() };
}

function statusChip(status: "draft" | "posted") {
  return (
    <span className={`jv-status is-${status}`}>
      <span aria-hidden="true">{status === "posted" ? "●" : "○"}</span>
      {status === "posted" ? "Issued" : "Draft"}
    </span>
  );
}

function JournalPageSkeleton({ variant }: { variant: "form" | "detail" }) {
  const isDetail = variant === "detail";
  return (
    <section
      className={`journal-vouchers jv-loading-page is-${variant}`}
      aria-busy="true"
      aria-label={`Loading journal voucher ${variant}`}
    >
      <div className="jv-loading-heading">
        <p role="status">Loading journal voucher…</p>
        <span className="jv-skeleton jv-skeleton-title" aria-hidden="true" />
        <span className="jv-skeleton jv-skeleton-copy" aria-hidden="true" />
      </div>
      <div className="jv-card jv-loading-card">
        <span
          className="jv-skeleton jv-skeleton-section-title"
          aria-hidden="true"
        />
        <div className="jv-loading-fields">
          {Array.from({ length: isDetail ? 4 : 5 }, (_, index) => (
            <span
              key={index}
              className="jv-skeleton jv-skeleton-field"
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
      <div className="jv-table-wrap jv-loading-lines">
        <span
          className="jv-skeleton jv-skeleton-section-title"
          aria-hidden="true"
        />
        {Array.from({ length: isDetail ? 4 : 5 }, (_, index) => (
          <span
            key={index}
            className="jv-skeleton jv-skeleton-line"
            aria-hidden="true"
          />
        ))}
      </div>
      {isDetail ? null : (
        <div className="jv-card jv-loading-card jv-loading-total">
          <span className="jv-skeleton jv-skeleton-total" aria-hidden="true" />
          <span className="jv-skeleton jv-skeleton-total" aria-hidden="true" />
        </div>
      )}
    </section>
  );
}

function companyAddressText(profile: CompanyProfile): string {
  const region = [profile.state_code, profile.postal_code]
    .filter(Boolean)
    .join(" ");
  return [profile.address?.trim(), region].filter(Boolean).join(", ");
}

function companySellerForPdf(
  profile: CompanyProfile,
  settings: CompanySellerSettings,
) {
  return {
    ...settings,
    ...profile,
    company_name: profile.legal_name,
    address: {
      address_line1: profile.address ?? "",
      state_code: profile.state_code,
      postal_code: profile.postal_code,
    },
  };
}

function retryNotice(retry: RetryState) {
  return retry.remaining > 0 ? (
    <p className="jv-retry-note" role="status">
      Retry available in {retry.remaining} seconds.
    </p>
  ) : null;
}

function requestIdText(requestId?: string, message = "") {
  if (
    !requestId ||
    message.includes(`Request ID: ${requestId}`) ||
    message.includes(`Reference: ${requestId}`)
  ) {
    return null;
  }
  return <small className="jv-request-id">Reference: {requestId}</small>;
}

function normalizedAccountName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function matchingCompanyAccounts(
  accounts: JournalAccount[],
  companyNames: string[],
): JournalAccount[] {
  const names = new Set(
    companyNames.map(normalizedAccountName).filter(Boolean),
  );
  return accounts.filter((account) =>
    names.has(normalizedAccountName(account.name)),
  );
}

function accountControlId(
  accounts: JournalAccount[],
  code: "SYS-AR" | "SYS-AP",
): string | undefined {
  return accounts.find((account) => account.code.toUpperCase() === code)?.id;
}

async function loadActiveParties(
  companyId: string,
  signal: AbortSignal,
): Promise<Party[]> {
  const source = await getPartyDataSource();
  const parties: Party[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const result = await source.list(
      companyId,
      { is_active: true, per_page: 100, page },
      signal,
    );
    parties.push(...result.data.filter((party) => party.is_active));
    lastPage = Math.max(lastPage, result.last_page);
    page += 1;
  } while (page <= lastPage);
  return parties;
}

function useListFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPage = Number(searchParams.get("page") ?? "1");
  const rawPerPage = Number(searchParams.get("per_page") ?? "25");
  const perPage: 25 | 50 | 100 =
    rawPerPage === 50 || rawPerPage === 100 ? rawPerPage : 25;
  const statusValue = searchParams.get("status");
  const status =
    statusValue === "draft" || statusValue === "posted" ? statusValue : "all";
  const params = useMemo<JournalListParams>(
    () => ({
      name: searchParams.get("name")?.trim() || undefined,
      financial_year_id: searchParams.get("financial_year_id") || undefined,
      status: status === "all" ? undefined : status,
      from_date: searchParams.get("from_date") || undefined,
      to_date: searchParams.get("to_date") || undefined,
      per_page: perPage,
      page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    }),
    [searchParams, status, perPage, rawPage],
  );

  const update = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "page") next.delete("page");
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );
  return { params, status, update };
}

function JournalNameSearch({
  initialValue,
  onSearch,
}: {
  initialValue: string;
  onSearch: (value: string) => void;
}) {
  const inputId = useId();
  const [searchState, setSearchState] = useState({
    initialValue,
    query: initialValue,
  });
  const query =
    searchState.initialValue === initialValue
      ? searchState.query
      : initialValue;

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (normalizedQuery === initialValue) return undefined;
    const timer = window.setTimeout(() => onSearch(normalizedQuery), 250);
    return () => window.clearTimeout(timer);
  }, [initialValue, onSearch, query]);

  return (
    <div className="jv-name-search-wrap">
      <label
        className="topbar-invoice-search-field jv-name-search-field"
        htmlFor={inputId}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.8" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          id={inputId}
          type="search"
          aria-label="Search journals"
          value={query}
          placeholder="Search journals…"
          autoComplete="off"
          onChange={(event) =>
            setSearchState({
              initialValue,
              query: event.currentTarget.value,
            })
          }
        />
        {query ? (
          <button
            type="button"
            className="topbar-invoice-search-clear"
            aria-label="Clear journal search"
            onClick={() => setSearchState({ initialValue, query: "" })}
          >
            ×
          </button>
        ) : null}
      </label>
    </div>
  );
}

type JournalColumn =
  | "entry_date"
  | "reference"
  | "payment_method"
  | "total"
  | "status"
  | "created_by"
  | "issued_at";

const journalColumnOptions: Array<{ value: JournalColumn; label: string }> = [
  { value: "entry_date", label: "Entry Date" },
  { value: "reference", label: "Reference" },
  { value: "payment_method", label: "Payment Method" },
  { value: "total", label: "Total" },
  { value: "status", label: "Status" },
  { value: "created_by", label: "Created By" },
  { value: "issued_at", label: "Issued At" },
];

async function excludeReceiptJournals(
  companyId: string,
  entries: JournalEntry[],
  signal: AbortSignal,
): Promise<JournalEntry[]> {
  const paymentIds = Array.from(
    new Set(
      entries.flatMap((entry) =>
        entry.source_type?.trim().toLowerCase() === "payment" && entry.source_id
          ? [entry.source_id]
          : [],
      ),
    ),
  );
  if (paymentIds.length === 0) return entries;

  const paymentSource = await getPaymentDataSource();
  const payments = await Promise.all(
    paymentIds.map(async (paymentId) => {
      const payment = await paymentSource.get(companyId, paymentId, signal);
      return [paymentId, payment.direction?.trim().toLowerCase()] as const;
    }),
  );
  const directionByPaymentId = new Map(payments);
  const receiptJournalIds = new Set(
    entries.flatMap((entry) =>
      entry.source_type?.trim().toLowerCase() === "payment" &&
        entry.source_id &&
        directionByPaymentId.get(entry.source_id) === "receipt"
        ? [entry.id]
        : [],
    ),
  );
  return entries.filter((entry) => !receiptJournalIds.has(entry.id));
}

function ListError({
  error,
  retry,
  countdown,
  retrying,
}: {
  error: PageError;
  retry: () => void;
  countdown: RetryState;
  retrying: boolean;
}) {
  return (
    <div className="jv-alert is-error" role="alert">
      <p>{error.message}</p>
      {requestIdText(error.requestId, error.message)}
      {retrying ? (
        retryNotice(countdown)
      ) : (
        <button type="button" className="secondary-button" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function JournalListPage({ companyId, permissions }: Props) {
  const canView = can("accounting.view", permissions);
  const canManage = can("accounting.manage", permissions);
  const { source, error: sourceError } = useJournalSource();
  const navigate = useNavigate();
  const { params, status, update: updateFilter } = useListFilters();
  const [years, setYears] = useState<JournalFinancialYear[]>([]);
  const [page, setPage] = useState<JournalPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<PageError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [hiddenColumns, setHiddenColumns] = useState<Set<JournalColumn>>(
    () => new Set(),
  );
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const retry = useRetryCountdown();
  const retryStart = retry.start;

  useEffect(() => {
    if (!source || !canView) return undefined;
    const controller = new AbortController();
    void source
      .listFinancialYears(companyId, controller.signal)
      .then((allYears) => {
        if (!controller.signal.aborted) setYears(allYears);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setFailure(pageError(caught));
      });
    return () => controller.abort();
  }, [source, companyId, canView]);

  useEffect(() => {
    if (!source || !canView) return undefined;
    const controller = new AbortController();
    void source
      .list(companyId, params, controller.signal)
      .then(async (result) => {
        if (controller.signal.aborted) return;
        const data = await excludeReceiptJournals(
          companyId,
          result.data,
          controller.signal,
        );
        if (!controller.signal.aborted) setPage({ ...result, data });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setFailure(pageError(caught));
          if (caught instanceof ApiError && caught.status === 429) {
            retryStart(caught.retryAfterSeconds ?? 0);
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [source, companyId, canView, params, attempt, retryStart]);

  const update = useCallback(
    (key: string, value: string) => {
      setLoading(true);
      setFailure(null);
      updateFilter(key, value);
    },
    [updateFilter],
  );
  const updateNameSearch = useCallback(
    (name: string) => update("name", name),
    [update],
  );
  const activeFilterCount = [
    params.financial_year_id,
    params.from_date,
    params.to_date,
  ].filter(Boolean).length;

  const pageNumber = params.page;
  const pageCount = page?.last_page ?? 1;
  const draftOnPage =
    page?.data.filter((entry) => entry.status === "draft").length ?? 0;
  const issuedOnPage =
    page?.data.filter((entry) => entry.status === "posted").length ?? 0;
  const showColumn = (column: JournalColumn) => !hiddenColumns.has(column);
  const visibleColumnCount =
    2 +
    journalColumnOptions.filter((option) => showColumn(option.value)).length;
  const toggleColumn = (column: JournalColumn) =>
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });

  const retryList = () => {
    if (retry.remaining > 0) return;
    setLoading(true);
    setFailure(null);
    setAttempt((current) => current + 1);
  };

  if (!canView) {
    return (
      <section className="journal-vouchers jv-list-page">
        <div className="jv-alert is-warning" role="alert">
          You cannot view journal vouchers.
        </div>
      </section>
    );
  }

  if (sourceError) {
    return (
      <section className="journal-vouchers jv-list-page">
        <div className="jv-alert is-error" role="alert">
          {sourceError}
        </div>
      </section>
    );
  }

  return (
    <section className="journal-vouchers jv-list-page">
      <div className="jv-stats" aria-label="Voucher summary">
        <div className="jv-stat">
          <span>Total vouchers</span>
          <strong>{loading ? "…" : (page?.total ?? 0)}</strong>
          <small>Matching current filters</small>
        </div>
        <div className="jv-stat is-ok">
          <span>Issued</span>
          <strong>{loading ? "…" : issuedOnPage}</strong>
          <small>On this page</small>
        </div>
        <div className="jv-stat is-warn">
          <span>Drafts</span>
          <strong>{loading ? "…" : draftOnPage}</strong>
          <small>On this page</small>
        </div>
        <div className="jv-stat is-info">
          <span>Page</span>
          <strong>
            {pageNumber} / {pageCount}
          </strong>
          <small>{params.per_page} rows per page</small>
        </div>
      </div>

      <div className="jv-filter-panel" aria-label="Journal voucher filters">
        <div className="jv-filter-group">
          <span id="jv-status-label">Status</span>
          <div
            className="jv-status-filter"
            role="group"
            aria-labelledby="jv-status-label"
          >
            {(["all", "draft", "posted"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={status === value}
                onClick={() => update("status", value === "all" ? "" : value)}
              >
                {value === "all"
                  ? "All"
                  : value === "draft"
                    ? "Draft"
                    : "Issued"}
              </button>
            ))}
          </div>
        </div>
        <div className="jv-search-controls">
          <JournalNameSearch
            initialValue={params.name ?? ""}
            onSearch={updateNameSearch}
          />
          <button
            type="button"
            className="secondary-button jv-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="jv-advanced-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path d="M3 4h14l-5.5 6.2v4.3l-3 1.5v-5.8L3 4Z" />
            </svg>
            Filter
            {activeFilterCount ? (
              <span className="jv-filter-count" aria-hidden="true">
                {activeFilterCount}
              </span>
            ) : null}
          </button>
        </div>
        {filtersOpen ? (
          <div
            className="jv-advanced-filters"
            id="jv-advanced-filters"
            aria-label="Voucher filters"
          >
            <label>
              Financial year
              <select
                aria-label="Filter by financial year"
                value={params.financial_year_id ?? ""}
                onChange={(event) =>
                  update("financial_year_id", event.currentTarget.value)
                }
              >
                <option value="">All financial years</option>
                {years.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              From
              <input
                type="date"
                aria-label="From date"
                value={params.from_date ?? ""}
                onChange={(event) =>
                  update("from_date", event.currentTarget.value)
                }
              />
            </label>
            <label>
              To
              <input
                type="date"
                aria-label="To date"
                value={params.to_date ?? ""}
                onChange={(event) =>
                  update("to_date", event.currentTarget.value)
                }
              />
            </label>
          </div>
        ) : null}
        <div className="invoice-controls jv-list-controls">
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
                  {journalColumnOptions.map((option) => (
                    <label key={option.value} className="invoice-menu-checkbox">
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
          {canManage ? (
            <Link
              className="primary-button jv-record-voucher"
              to="/accounting/journals/new"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M8 3v10M3 8h10" />
              </svg>
              Record Voucher
            </Link>
          ) : null}
        </div>
      </div>

      {failure ? (
        <ListError
          error={failure}
          retry={retryList}
          countdown={retry}
          retrying={retry.remaining > 0}
        />
      ) : null}

      <div className="jv-table-wrap jv-list-table-wrap">
        <table className="jv-table jv-list-table">
          <thead>
            <tr>
              <th scope="col">Voucher ID</th>
              <th scope="col">Voucher Name</th>
              {showColumn("entry_date") ? (
                <th scope="col">Entry Date</th>
              ) : null}
              {showColumn("reference") ? <th scope="col">Reference</th> : null}
              {showColumn("payment_method") ? (
                <th scope="col">Payment Method</th>
              ) : null}
              {showColumn("total") ? (
                <th scope="col" className="jv-number-cell">
                  Total
                </th>
              ) : null}
              {showColumn("status") ? <th scope="col">Status</th> : null}
              {showColumn("created_by") ? (
                <th scope="col">Created By</th>
              ) : null}
              {showColumn("issued_at") ? <th scope="col">Issued At</th> : null}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }, (_, index) => (
                <tr key={`loading-${index}`} aria-hidden="true">
                  <td colSpan={visibleColumnCount}>
                    <span className="jv-skeleton" />
                  </td>
                </tr>
              ))
            ) : page?.data.length ? (
              page.data.map((entry) => (
                <JournalListRow
                  key={entry.id}
                  entry={entry}
                  showColumn={showColumn}
                  onOpen={() =>
                    navigate(
                      `/accounting/journals/${encodeURIComponent(entry.id)}`,
                    )
                  }
                />
              ))
            ) : !failure ? (
              <tr>
                <td colSpan={visibleColumnCount}>
                  <div className="jv-empty-state">
                    <span className="jv-empty-icon" aria-hidden="true">
                      ▤
                    </span>
                    <strong>No journal vouchers found</strong>
                    <p>
                      {canManage
                        ? "Create a draft voucher to record an accounting entry."
                        : "Try changing the filters or date range."}
                    </p>
                    {canManage ? (
                      <Link
                        className="primary-button"
                        to="/accounting/journals/new"
                      >
                        Record Voucher
                      </Link>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <FinancePagination
        page={pageNumber}
        pageSize={params.per_page}
        pageSizes={[25, 50, 100]}
        itemCount={page?.data.length ?? 0}
        itemLabel="Vouchers"
        itemLabelSingular="Voucher"
        canPrevious={pageNumber > 1 && !loading}
        canNext={pageNumber < pageCount && !loading}
        onPageSizeChange={(size) => update("per_page", String(size))}
        onPrevious={() => update("page", String(Math.max(1, pageNumber - 1)))}
        onNext={() =>
          update("page", String(Math.min(pageCount, pageNumber + 1)))
        }
      />
    </section>
  );
}

function JournalListRow({
  entry,
  onOpen,
  showColumn,
}: {
  entry: JournalEntry;
  onOpen: () => void;
  showColumn: (column: JournalColumn) => boolean;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };
  const posted = splitDateTime(entry.posted_at);
  return (
    <tr
      className="jv-clickable-row"
      tabIndex={0}
      aria-label={`Open ${entry.document_number ?? "draft journal voucher"}`}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
    >
      <td>
        <span className={`jv-docno${entry.document_number ? "" : " is-draft"}`}>
          {entry.document_number ?? "Draft"}
        </span>
      </td>
      <td className="jv-name-cell" title={entry.name || "Unnamed voucher"}>
        <span className="jv-truncated">{entry.name || "—"}</span>
      </td>
      {showColumn("entry_date") ? (
        <td>{formatJournalDate(entry.entry_date)}</td>
      ) : null}
      {showColumn("reference") ? (
        <td>
          {entry.reference ? (
            <span className="jv-ref">{entry.reference}</span>
          ) : (
            "—"
          )}
        </td>
      ) : null}
      {showColumn("payment_method") ? (
        <td>
          {entry.payment_method ? (
            <span className="jv-method">
              {storedPaymentMethodLabel(entry.payment_method)}
            </span>
          ) : (
            "—"
          )}
        </td>
      ) : null}
      {showColumn("total") ? (
        <td className="jv-number-cell">
          <span className="jv-amount">
            {formatIndianRupees(entry.total_debit)}
          </span>
        </td>
      ) : null}
      {showColumn("status") ? <td>{statusChip(entry.status)}</td> : null}
      {showColumn("created_by") ? <td>{entry.creator?.name || "—"}</td> : null}
      {showColumn("issued_at") ? (
        <td>
          {posted.time ? (
            <span className="jv-datetime">
              {posted.date}
              <small>{posted.time}</small>
            </span>
          ) : (
            "—"
          )}
        </td>
      ) : null}
    </tr>
  );
}

function DraftNavigationGuard({ dirty }: { dirty: boolean }) {
  const location = useLocation();
  useEffect(() => {
    if (!dirty) return undefined;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const interceptNavigation = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === "_blank"
      ) {
        return;
      }
      const next = new URL(anchor.href, window.location.href);
      if (
        next.origin !== window.location.origin ||
        next.pathname === location.pathname
      ) {
        return;
      }
      if (!window.confirm("You have unsaved changes. Leave this page?")) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", interceptNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", interceptNavigation, true);
    };
  }, [dirty, location.pathname]);
  return null;
}

function draftSignature(draft: JournalDraft): string {
  return JSON.stringify({
    financial_year_id: draft.financial_year_id,
    entry_date: draft.entry_date,
    payment_method: draft.payment_method,
    name: draft.name,
    reference: draft.reference,
    narration: draft.narration,
    lines: draft.lines.map(
      ({ account_id, party_id, description, debit, credit }) => ({
        account_id,
        party_id,
        description,
        debit,
        credit,
      }),
    ),
  });
}

function localToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

function selectDefaultYear(
  years: JournalFinancialYear[],
  entryDate: string,
): string {
  return (
    years.find(
      (year) =>
        datePart(entryDate) >= datePart(year.start_date) &&
        datePart(entryDate) <= datePart(year.end_date),
    )?.id ??
    years.find((year) => year.is_current)?.id ??
    years[0]?.id ??
    ""
  );
}

function writeAmount(
  current: JournalLineDraft,
  field: "debit" | "credit",
  value: string,
): Partial<JournalLineDraft> {
  const parsed = parseMoneyToMinorUnits(value);
  if (parsed !== null && parsed > 0n) {
    return {
      [field]: value,
      [field === "debit" ? "credit" : "debit"]: "0.00",
    };
  }
  return {
    [field]: value,
    [field === "debit" ? "credit" : "debit"]:
      current[field === "debit" ? "credit" : "debit"],
  };
}

export function JournalFormPage({
  companyId,
  companyNames = EMPTY_COMPANY_NAMES,
  permissions,
}: Props) {
  const canManage = can("accounting.manage", permissions);
  const { source, error: sourceError } = useJournalSource();
  const { id } = useParams();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<JournalAccount[]>([]);
  const [accountsCapped, setAccountsCapped] = useState(false);
  const [years, setYears] = useState<JournalFinancialYear[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [paymentMethodsLoading, setPaymentMethodsLoading] = useState(true);
  const [paymentMethodsError, setPaymentMethodsError] = useState("");
  const [record, setRecord] = useState<JournalDetail | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentTitle, setAttachmentTitle] = useState("");
  const [attachmentError, setAttachmentError] = useState("");
  const [parties, setParties] = useState<Party[]>([]);
  const [partiesLoading, setPartiesLoading] = useState(true);
  const [partyLoadError, setPartyLoadError] = useState("");
  const [initialDraft] = useState(() => createEmptyJournalDraft(localToday()));
  const [draft, setDraft] = useState<JournalDraft>(initialDraft);
  const draftRef = useRef(draft);
  const [savedSignature, setSavedSignature] = useState("");
  const [loading, setLoading] = useState(Boolean(id));
  const [lookupsLoading, setLookupsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PageError | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedMessage, setSavedMessage] = useState("");
  const [createUncertain, setCreateUncertain] = useState(false);
  const [approval, setApproval] = useState<JournalApproval | null>(null);
  const [attempt, setAttempt] = useState(0);
  const initializedYear = useRef(false);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const retry = useRetryCountdown();
  const retryStart = retry.start;
  const signature = draftSignature(draft);
  const companyAccountMatches = matchingCompanyAccounts(accounts, companyNames);
  const companyAccountId =
    companyAccountMatches.length === 1
      ? (companyAccountMatches[0]?.id ?? "")
      : "";
  const companyAccount = accounts.find(
    (account) => account.id === companyAccountId,
  );
  const dirty =
    (Boolean(savedSignature) && signature !== savedSignature) ||
    Boolean(attachmentFile) ||
    Boolean(attachmentTitle.trim());
  const selectedYear = useMemo(
    () =>
      years.find((year) => year.id === draft.financial_year_id) ??
      record?.financial_year ??
      undefined,
    [years, draft.financial_year_id, record?.financial_year],
  );
  const totals = calculateJournalTotals(draft.lines);
  const validationErrors = validateJournalDraft(
    draft,
    accounts,
    selectedYear && !years.some((year) => year.id === selectedYear.id)
      ? [...years, selectedYear]
      : years,
    false,
    paymentMethods.map((method) => method.value),
    companyAccountId,
  );
  const currentId = record?.id ?? id;
  const companyAccountError =
    companyAccountMatches.length === 0
      ? "Company journal setup is unavailable."
      : companyAccountMatches.length > 1
        ? "Company journal setup has multiple matches."
        : "";
  const receivableAccountId = accountControlId(accounts, "SYS-AR");
  const payableAccountId = accountControlId(accounts, "SYS-AP");
  const missingPartyControlAccounts =
    (parties.some(
      (party) => party.type === "customer" || party.type === "both",
    ) &&
      !receivableAccountId) ||
    (parties.some(
      (party) => party.type === "vendor" || party.type === "both",
    ) &&
      !payableAccountId);
  const isPosted = record?.status === "posted";
  const approvalPending = approval?.status === "pending";
  const readOnly = !canManage || isPosted || approvalPending;

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const focusErrors = () => {
    requestAnimationFrame(() => errorSummaryRef.current?.focus());
  };

  const updateField = <K extends keyof JournalDraft>(
    key: K,
    value: JournalDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setError(null);
    setSavedMessage("");
  };

  const updateLine = (index: number, patch: Partial<JournalLineDraft>) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(next).forEach((key) => {
        if (key === `lines.${index}` || key.startsWith(`lines.${index}.`)) {
          delete next[key];
        }
      });
      delete next.lines;
      return next;
    });
    setError(null);
    setSavedMessage("");
  };

  useEffect(() => {
    if (!source || !canManage) return undefined;
    const controller = new AbortController();
    void Promise.all([
      source.listAccounts(companyId, controller.signal),
      source.listOpenFinancialYears(companyId, controller.signal),
    ])
      .then(([accountResult, openYears]) => {
        if (controller.signal.aborted) return;
        setAccounts(accountResult.data);
        setAccountsCapped(accountResult.capped);
        setYears(openYears);
        const companyAccounts = matchingCompanyAccounts(
          accountResult.data,
          companyNames,
        );
        const matchedCompanyAccount =
          companyAccounts.length === 1 ? companyAccounts[0] : undefined;
        if (!id && !initializedYear.current) {
          initializedYear.current = true;
          const next = {
            ...draftRef.current,
            financial_year_id: selectDefaultYear(
              openYears,
              draftRef.current.entry_date,
            ),
            lines: draftRef.current.lines.map((line, index) =>
              index === 0
                ? {
                  ...line,
                  account_id: matchedCompanyAccount?.id ?? "",
                  party_id: "",
                }
                : line,
            ),
          };
          setDraft(next);
          setSavedSignature(draftSignature(next));
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(pageError(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLookupsLoading(false);
      });
    return () => controller.abort();
  }, [source, companyId, companyNames, canManage, id, attempt]);

  useEffect(() => {
    if (!canManage) return undefined;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return [];
        setParties([]);
        setPartiesLoading(true);
        setPartyLoadError("");
        return loadActiveParties(companyId, controller.signal);
      })
      .then((loadedParties) => {
        if (!controller.signal.aborted) setParties(loadedParties);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          const failure = pageError(caught);
          setPartyLoadError(pageErrorText(failure));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPartiesLoading(false);
      });
    return () => controller.abort();
  }, [companyId, canManage, attempt]);

  useEffect(() => {
    if (!canManage) return undefined;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return [];
        setPaymentMethods([]);
        setPaymentMethodsLoading(true);
        setPaymentMethodsError("");
        return getPaymentDataSource().then((paymentSource) =>
          paymentSource.paymentMethods(companyId, controller.signal),
        );
      })
      .then((methods) => {
        if (!controller.signal.aborted) setPaymentMethods(methods);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        const failure = pageError(caught);
        setPaymentMethodsError(pageErrorText(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setPaymentMethodsLoading(false);
      });
    return () => controller.abort();
  }, [companyId, canManage, attempt]);

  useEffect(() => {
    if (!id || !source || !canManage) {
      return undefined;
    }
    const controller = new AbortController();
    void source
      .get(companyId, id, controller.signal)
      .then((entry) => {
        if (controller.signal.aborted) return;
        setRecord(entry);
        const next = journalToDraft(entry);
        setDraft(next);
        setSavedSignature(draftSignature(next));
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(pageError(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [source, companyId, id, canManage, attempt]);

  const saveCurrent = useCallback(
    async (navigateAfterCreate = true): Promise<JournalDetail | null> => {
      const invalid = validateJournalDraft(
        draft,
        accounts,
        selectedYear && !years.some((year) => year.id === selectedYear.id)
          ? [...years, selectedYear]
          : years,
        false,
        paymentMethods.map((method) => method.value),
        companyAccountId,
      );
      if (Object.keys(invalid).length) {
        setErrors(invalid);
        setError({
          message: "Review the highlighted fields before saving this draft.",
        });
        focusErrors();
        return null;
      }
      if (attachmentFile) {
        const fileError = journalDocumentFileError(attachmentFile);
        if (fileError) {
          setAttachmentError(fileError);
          return null;
        }
      }
      if (!source) return null;
      setError(null);
      setErrors({});
      try {
        const result = currentId
          ? await source.update(
            companyId,
            currentId,
            toJournalUpdateInput(draft),
          )
          : await source.create(companyId, toJournalCreateInput(draft));
        setRecord(result);
        const nextDraft = journalToDraft(result);
        setDraft(nextDraft);
        setSavedSignature(draftSignature(nextDraft));
        setCreateUncertain(false);
        if (attachmentFile) {
          try {
            await source.uploadDocument(
              companyId,
              result.id,
              attachmentFile,
              attachmentTitle,
            );
            setAttachmentFile(null);
            setAttachmentTitle("");
            setAttachmentError("");
            setSavedMessage("Draft and attachment saved.");
          } catch (caught) {
            const uploadError = pageError(caught);
            setError({
              ...uploadError,
              message: `Draft saved, but attachment upload failed: ${uploadError.message}`,
            });
            setAttachmentError(uploadError.message);
            if (caught instanceof ApiError && caught.status === 429) {
              retryStart(caught.retryAfterSeconds ?? 0);
            }
            if (!currentId) {
              navigate(
                `/accounting/journals/${encodeURIComponent(result.id)}/edit`,
                { replace: true },
              );
            }
            focusErrors();
            return null;
          }
        } else {
          setSavedMessage("Draft saved.");
        }
        if (!currentId && navigateAfterCreate) {
          navigate(
            `/accounting/journals/${encodeURIComponent(result.id)}/edit`,
            {
              replace: true,
            },
          );
        }
        return result;
      } catch (caught) {
        const apiError = pageError(caught);
        setError({
          ...apiError,
          message:
            !currentId &&
              caught instanceof ApiError &&
              (caught.kind === "network" || caught.kind === "timeout")
              ? "The draft may have been created. Check the draft list before saving again."
              : apiError.message,
        });
        setErrors(fieldErrors(caught));
        if (caught instanceof ApiError && caught.status === 429) {
          retryStart(caught.retryAfterSeconds ?? 0);
        }
        if (
          !currentId &&
          caught instanceof ApiError &&
          (caught.kind === "network" || caught.kind === "timeout")
        ) {
          setCreateUncertain(true);
        }
        focusErrors();
        return null;
      }
    },
    [
      draft,
      accounts,
      years,
      selectedYear,
      source,
      currentId,
      companyId,
      navigate,
      retryStart,
      paymentMethods,
      attachmentFile,
      attachmentTitle,
      companyAccountId,
    ],
  );

  const saveDraft = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (busy || readOnly || retry.remaining > 0) return;
    setBusy(true);
    try {
      await saveCurrent();
    } finally {
      setBusy(false);
    }
  };

  const handlePost = async () => {
    if (busy || readOnly || retry.remaining > 0) return;
    const invalid = validateJournalDraft(
      draft,
      accounts,
      selectedYear && !years.some((year) => year.id === selectedYear.id)
        ? [...years, selectedYear]
        : years,
      true,
      paymentMethods.map((method) => method.value),
      companyAccountId,
    );
    if (Object.keys(invalid).length) {
      setErrors(invalid);
      setError({
        message: "The voucher must be valid and balanced before posting.",
      });
      focusErrors();
      return;
    }
    if (
      !window.confirm(
        "Posting assigns a voucher number, records the entry in the ledger and locks it. Issued vouchers cannot be edited or deleted.",
      )
    ) {
      return;
    }
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const entry = dirty || !currentId ? await saveCurrent(false) : record;
      if (!entry) return;
      const result: JournalPostResult = await source.post(companyId, entry.id);
      setRecord(result.journal);
      if (result.responseStatus === 202) {
        setApproval(result.approval);
        setSavedMessage(
          "Submitted for approval. Nothing has been posted to the ledger yet.",
        );
      } else {
        setApproval(null);
        setSavedMessage("Voucher issued.");
        navigate(`/accounting/journals/${encodeURIComponent(entry.id)}`, {
          replace: true,
        });
      }
    } catch (caught) {
      setError(pageError(caught));
      setErrors(fieldErrors(caught));
      if (caught instanceof ApiError && caught.status === 429) {
        retryStart(caught.retryAfterSeconds ?? 0);
      }
      focusErrors();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!currentId || !source || busy || retry.remaining > 0) return;
    if (
      !window.confirm(
        "Delete this draft journal voucher? This action cannot be undone.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await source.deleteDraft(companyId, currentId);
      navigate("/accounting/journals", { replace: true });
    } catch (caught) {
      setError(pageError(caught));
      if (caught instanceof ApiError && caught.status === 429) {
        retryStart(caught.retryAfterSeconds ?? 0);
      }
      focusErrors();
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    void saveDraft(event);
  };

  if (!canManage) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-warning" role="alert">
          You do not have permission to create or edit journal vouchers.
        </div>
      </section>
    );
  }
  if (sourceError) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-error" role="alert">
          {sourceError}
        </div>
      </section>
    );
  }
  if (loading || lookupsLoading || paymentMethodsLoading) {
    return <JournalPageSkeleton variant="form" />;
  }
  if (error?.status === 404) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-error" role="alert">
          {error.message}
          {requestIdText(error.requestId, error.message)}
        </div>
        <Link to="/accounting/journals">Back to journal vouchers</Link>
      </section>
    );
  }
  if (isPosted) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-warning" role="status">
          This voucher is issued and cannot be edited.
        </div>
        <Link to={`/accounting/journals/${encodeURIComponent(record.id)}`}>
          View voucher
        </Link>
      </section>
    );
  }

  const yearDateState = selectedYear
    ? journalDateInYear(draft.entry_date, selectedYear)
    : null;
  const totalsLabel = totals.balanced
    ? "Balanced"
    : `Out of balance by ${formatIndianRupees(totals.difference)}`;
  const postEnabled =
    !readOnly &&
    !busy &&
    retry.remaining === 0 &&
    Object.keys(validationErrors).length === 0 &&
    totals.balanced;
  const cancel = () => {
    if (
      dirty &&
      !window.confirm("You have unsaved changes. Leave this page?")
    ) {
      return;
    }
    navigate(
      currentId
        ? `/accounting/journals/${encodeURIComponent(currentId)}`
        : "/accounting/journals",
    );
  };

  const lineCount = draft.lines.length;
  const documentLabel = record?.document_number ?? null;

  return (
    <section className="journal-vouchers">
      <DraftNavigationGuard dirty={dirty} />
      <header className="jv-page-heading jv-entry-head">
        <div className="jv-entry-title">
          <nav className="jv-crumbs" aria-label="Breadcrumb">
            <Link to="/accounting/journals">Journal vouchers</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">
              {currentId ? "Edit draft" : "New voucher"}
            </span>
          </nav>
          <div className="jv-entry-title-row">
            <h2>
              {currentId ? "Edit journal voucher" : "Create journal voucher"}
            </h2>
            {documentLabel ? (
              <span className="jv-docno">{documentLabel}</span>
            ) : null}
            {statusChip("draft")}
          </div>
        </div>
        <p className="jv-entry-note">
          Save a draft first. Posting is a separate action and cannot be undone.
        </p>
      </header>

      {error ? (
        <div
          ref={errorSummaryRef}
          className="jv-alert is-error"
          role="alert"
          tabIndex={-1}
          aria-live="assertive"
        >
          <p>{error.message}</p>
          {requestIdText(error.requestId, error.message)}
          {createUncertain ? (
            <p>
              <Link to="/accounting/journals">Check the draft list</Link> before
              you decide whether to save again.
            </p>
          ) : null}
          {retryNotice(retry)}
          {!lookupsLoading && (!accounts.length || !years.length) ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setError(null);
                setLookupsLoading(true);
                setAttempt((current) => current + 1);
              }}
            >
              Reload journal setup
            </button>
          ) : null}
          {Object.keys(errors).length ? (
            <ul>
              {Object.entries(errors).map(([field, message]) => (
                <li key={field}>
                  <a href={`#${fieldId(field)}`}>{message}</a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {accountsCapped ? (
        <div className="jv-alert is-warning" role="status">
          Some journal setup records may be unavailable. Contact an
          administrator if a company or party option is missing.
        </div>
      ) : null}
      {!currentId && !lookupsLoading && companyAccountError ? (
        <div className="jv-alert is-error" role="alert">
          <p>{companyAccountError}</p>
          <p>
            The first voucher line is reserved for the current company. Contact
            an administrator to resolve the company setup.
          </p>
        </div>
      ) : null}
      {!years.length && !record?.financial_year ? (
        <div className="jv-alert is-warning" role="status">
          No open financial year is available.{" "}
          <Link to="/admin/financial-years">Manage financial years</Link> before
          creating a voucher.
        </div>
      ) : null}
      {approvalPending ? (
        <div className="jv-alert is-info" role="status">
          <strong>Submitted for approval</strong>
          <p>
            This voucher remains a draft. Nothing is posted until an approver
            approves it. Editing, posting, and deletion are disabled while this
            request is pending.
          </p>
          <ApprovalSummary approval={approval} />
        </div>
      ) : null}
      {savedMessage ? (
        <div className="jv-alert is-success" role="status">
          {savedMessage}
        </div>
      ) : null}

      <form className="jv-form jv-entry-form" onSubmit={submit} noValidate>
        <section className="jv-panel" aria-labelledby="jv-details-heading">
          <div className="jv-panel-head">
            <h3 id="jv-details-heading">Voucher details</h3>
          </div>
          <div className="jv-panel-body jv-details-grid">
            <label htmlFor="jv-financial-year">
              <span className="jv-label">Financial year</span>
              {currentId ? (
                <input
                  id="jv-financial-year"
                  value={
                    record?.financial_year?.name ??
                    selectedYear?.name ??
                    record?.financial_year_id ??
                    ""
                  }
                  readOnly
                  aria-describedby="jv-financial-year-help"
                />
              ) : (
                <select
                  id="jv-financial-year"
                  value={draft.financial_year_id}
                  onChange={(event) =>
                    updateField("financial_year_id", event.currentTarget.value)
                  }
                  aria-invalid={Boolean(errors.financial_year_id)}
                  aria-describedby="jv-financial-year-help jv-error-financial-year"
                  disabled={readOnly || !years.length}
                >
                  <option value="">Select financial year</option>
                  {years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              )}
              <small id="jv-financial-year-help" className="jv-hint">
                The financial year cannot be changed after the draft is created.
              </small>
              <FieldError
                id="jv-error-financial-year"
                message={errors.financial_year_id}
              />
            </label>
            <label htmlFor="jv-entry-date">
              <span className="jv-label">Entry date</span>
              <input
                id="jv-entry-date"
                type="date"
                value={draft.entry_date}
                onChange={(event) =>
                  updateField("entry_date", event.currentTarget.value)
                }
                aria-invalid={Boolean(errors.entry_date)}
                aria-describedby="jv-entry-date-help jv-error-entry-date"
                disabled={readOnly}
              />
              <small
                id="jv-entry-date-help"
                className={
                  yearDateState === false ? "jv-hint jv-field-warn" : "jv-hint"
                }
              >
                {yearDateState === false
                  ? "This date is outside the selected financial year; the server may reject it."
                  : "Use the accounting date for this voucher."}
              </small>
              <FieldError
                id="jv-error-entry-date"
                message={errors.entry_date}
              />
            </label>
            <label htmlFor="jv-payment-method">
              <span className="jv-label">Payment method</span>
              <select
                id="jv-payment-method"
                value={draft.payment_method}
                onChange={(event) =>
                  updateField("payment_method", event.currentTarget.value)
                }
                aria-invalid={Boolean(errors.payment_method)}
                aria-describedby="jv-payment-method-help jv-error-payment-method"
                disabled={readOnly}
              >
                <option value="">Not specified</option>
                {draft.payment_method &&
                  !paymentMethods.some(
                    (method) => method.value === draft.payment_method,
                  ) ? (
                  <option value={draft.payment_method}>
                    {storedPaymentMethodLabel(draft.payment_method)} (inactive
                    or unavailable)
                  </option>
                ) : null}
                {paymentMethods.map((method) => (
                  <option key={method.value} value={method.value}>
                    {paymentMethodLabel(method)}
                  </option>
                ))}
              </select>
              <small id="jv-payment-method-help" className="jv-hint">
                Optional. Choose an active company payment method.
              </small>
              {paymentMethodsError ? (
                <small className="jv-field-error" role="alert">
                  Could not load active payment methods: {paymentMethodsError}
                </small>
              ) : null}
              <FieldError
                id="jv-error-payment-method"
                message={errors.payment_method}
              />
            </label>
            <label htmlFor="jv-reference">
              <span className="jv-label">Reference</span>
              <input
                id="jv-reference"
                value={draft.reference}
                maxLength={100}
                onChange={(event) =>
                  updateField("reference", event.currentTarget.value)
                }
                aria-describedby="jv-reference-help jv-error-reference"
                readOnly={readOnly}
              />
              <small id="jv-reference-help" className="jv-hint">
                Optional source reference.
              </small>
              <FieldError id="jv-error-reference" message={errors.reference} />
            </label>
            <label htmlFor="jv-name" className="jv-span-2">
              <span className="jv-label">Voucher name</span>
              <input
                id="jv-name"
                value={draft.name}
                maxLength={100}
                onChange={(event) =>
                  updateField("name", event.currentTarget.value)
                }
                aria-invalid={Boolean(errors.name)}
                aria-describedby="jv-name-help jv-error-name"
                readOnly={readOnly}
              />
              <small id="jv-name-help" className="jv-hint">
                Use a short name to identify this voucher in the list.
              </small>
              <FieldError id="jv-error-name" message={errors.name} />
            </label>
            <label htmlFor="jv-narration" className="jv-span-2">
              <span className="jv-label">Narration</span>
              <textarea
                id="jv-narration"
                value={draft.narration}
                rows={1}
                maxLength={1000}
                onChange={(event) =>
                  updateField("narration", event.currentTarget.value)
                }
                aria-invalid={Boolean(errors.narration)}
                aria-describedby="jv-narration-help jv-error-narration"
                readOnly={readOnly}
              />
              <small id="jv-narration-help" className="jv-hint">
                Explain the business purpose of this journal entry.
              </small>
              <FieldError id="jv-error-narration" message={errors.narration} />
            </label>
          </div>
        </section>

        <section
          className="jv-panel jv-lines-panel"
          aria-labelledby="jv-lines-heading"
        >
          <div className="jv-panel-head">
            <div className="jv-panel-title">
              <h3 id="jv-lines-heading">
                Journal lines <span className="jv-count">{lineCount}</span>
              </h3>
              <p>
                The company line is fixed. Select a customer or vendor for every
                other line, including existing drafts.
              </p>
            </div>
            <div className="jv-line-heading-actions">
              <button
                type="button"
                className="secondary-button jv-btn-sm"
                disabled={readOnly || draft.lines.length >= 100}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    lines: [...current.lines, newJournalLine()],
                  }))
                }
              >
                <JvIcon name="plus" />
                Add line
              </button>
            </div>
          </div>
          <div className="jv-panel-notes">
            {errors.lines ? (
              <FieldError id="jv-error-lines" message={errors.lines} />
            ) : null}
            {partyLoadError ? (
              <div className="jv-alert is-error" role="alert">
                <p>Vendor and customer choices could not be loaded.</p>
                <p>{partyLoadError}</p>
              </div>
            ) : null}
            {!partyLoadError && missingPartyControlAccounts ? (
              <div className="jv-alert is-error" role="alert">
                <p>
                  Customer and vendor choices are unavailable because company
                  setup is incomplete. Contact an administrator.
                </p>
              </div>
            ) : null}
          </div>
          <div className="jv-table-wrap">
            <table className="jv-table jv-lines-table">
              <thead>
                <tr>
                  <th scope="col" className="jv-col-no">
                    #
                  </th>
                  <th scope="col" className="jv-col-party">
                    Party / Company
                  </th>
                  <th scope="col">Description</th>
                  <th scope="col" className="jv-number-cell jv-col-amount">
                    Debit (INR)
                  </th>
                  <th scope="col" className="jv-number-cell jv-col-amount">
                    Credit (INR)
                  </th>
                  <th scope="col" className="jv-col-actions">
                    <span className="jv-sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line, index) => (
                  <JournalLineEditor
                    key={line.rowId}
                    index={index}
                    line={line}
                    companyAccount={companyAccount}
                    isCompanyLine={
                      index === 0 &&
                      (!currentId || line.account_id === companyAccountId)
                    }
                    parties={parties}
                    partiesLoading={partiesLoading}
                    receivableAccountId={receivableAccountId}
                    payableAccountId={payableAccountId}
                    errors={errors}
                    disabled={readOnly}
                    onChange={(patch) => updateLine(index, patch)}
                    onDuplicate={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: [
                          ...current.lines.slice(0, index + 1),
                          newJournalLine(line),
                          ...current.lines.slice(index + 1),
                        ],
                      }))
                    }
                    onRemove={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: current.lines.filter(
                          (_, lineIndex) => lineIndex !== index,
                        ),
                      }))
                    }
                    canRemove={draft.lines.length > 2}
                    canDuplicate={draft.lines.length < 100}
                  />
                ))}
              </tbody>
              <tfoot>
                <tr
                  className={totals.balanced ? "is-balanced" : "is-unbalanced"}
                >
                  <th scope="row" colSpan={3}>
                    Total
                  </th>
                  <td className="jv-number-cell">
                    {formatIndianRupees(totals.debit)}
                  </td>
                  <td className="jv-number-cell">
                    {formatIndianRupees(totals.credit)}
                  </td>
                  <td />
                </tr>
                {!totals.balanced ? (
                  <tr className="jv-diff-row">
                    <th scope="row" colSpan={3}>
                      Difference
                    </th>
                    <td className="jv-number-cell" colSpan={2}>
                      {formatIndianRupees(totals.difference)}
                    </td>
                    <td />
                  </tr>
                ) : null}
              </tfoot>
            </table>
          </div>
          {record ? (
            <div className="jv-server-totals" role="status">
              <strong>Server totals</strong>
              <span>Debit {formatIndianRupees(record.total_debit)}</span>
              <span>Credit {formatIndianRupees(record.total_credit)}</span>
              {record.document_number ? (
                <span>Voucher {record.document_number}</span>
              ) : null}
            </div>
          ) : null}
        </section>

        <section
          className="jv-panel jv-attach-panel"
          aria-labelledby="jv-attachment-heading"
        >
          <div className="jv-panel-head">
            <h3 id="jv-attachment-heading">Supporting document</h3>
            <p>Optional. PDF, JPEG, or PNG, up to 10 MB.</p>
          </div>
          <div className="jv-panel-body jv-attach-grid">
            <label htmlFor="jv-document-file">
              <span className="jv-label">Attachment</span>
              <input
                id="jv-document-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  const fileError = file
                    ? journalDocumentFileError(file)
                    : null;
                  setAttachmentFile(fileError ? null : file);
                  setAttachmentError(fileError ?? "");
                  if (fileError) event.currentTarget.value = "";
                  setError(null);
                }}
                disabled={readOnly || busy}
                aria-describedby="jv-document-help jv-document-error"
              />
              <small id="jv-document-help" className="jv-inline-hint">
                Files are uploaded to this journal voucher when you save.
              </small>
              <small
                id="jv-document-error"
                className="jv-field-error"
                role={attachmentError ? "alert" : undefined}
              >
                {attachmentError}
              </small>
            </label>
            {attachmentFile ? (
              <label htmlFor="jv-document-title">
                <span className="jv-label">Attachment title</span>
                <input
                  id="jv-document-title"
                  value={attachmentTitle}
                  maxLength={255}
                  onChange={(event) =>
                    setAttachmentTitle(event.currentTarget.value)
                  }
                  disabled={readOnly || busy}
                />
                <small className="jv-inline-hint jv-document-selected">
                  Selected file: {attachmentFile.name} (
                  {Math.ceil(attachmentFile.size / 1024)} KB)
                </small>
              </label>
            ) : null}
          </div>
        </section>

        {retryNotice(retry)}

        <div className="jv-actionbar">
          <div
            className={`jv-balance ${totals.balanced ? "is-balanced" : "is-unbalanced"}`}
            role="status"
          >
            <span className="jv-balance-icon" aria-hidden="true">
              <JvIcon name={totals.balanced ? "check" : "alert"} />
            </span>
            <div>
              <strong>{totals.balanced ? "Balanced" : totalsLabel}</strong>
              <small>
                {totals.balanced
                  ? "Debit and credit totals match."
                  : "Save is allowed; posting is disabled."}
              </small>
            </div>
          </div>
          <div className="jv-actionbar-buttons">
            {currentId && !approvalPending ? (
              <button
                type="button"
                className="danger-button"
                onClick={() => void handleDelete()}
                disabled={readOnly || busy || retry.remaining > 0}
              >
                Delete draft
              </button>
            ) : null}
            <button
              type="button"
              className="cancel-button"
              onClick={cancel}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="secondary-button"
              disabled={
                readOnly ||
                busy ||
                lookupsLoading ||
                retry.remaining > 0 ||
                (!years.length && !record?.financial_year)
              }
            >
              {busy ? "Saving…" : "Save draft"}
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => void handlePost()}
              disabled={!postEnabled}
            >
              Post voucher
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

type JvIconName = "plus" | "copy" | "trash" | "check" | "alert";

function JvIcon({ name }: { name: JvIconName }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {name === "plus" ? <path d="M8 3.5v9M3.5 8h9" /> : null}
      {name === "copy" ? (
        <>
          <rect x="5.5" y="5.5" width="7" height="7" rx="1.5" />
          <path d="M10.5 5.5V5A1.5 1.5 0 0 0 9 3.5H5A1.5 1.5 0 0 0 3.5 5v4A1.5 1.5 0 0 0 5 10.5h.5" />
        </>
      ) : null}
      {name === "trash" ? (
        <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8h6l.5-8M6.8 7v3.5M9.2 7v3.5" />
      ) : null}
      {name === "check" ? <path d="M3.5 8.5l3 3 6-6.5" /> : null}
      {name === "alert" ? <path d="M8 4v5M8 11.5v.01" /> : null}
    </svg>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <small id={id} className="jv-field-error">
      {message ?? ""}
    </small>
  );
}

function fieldId(field: string): string {
  const [group, index, name] = field.split(".");
  if (group === "lines" && index && name) {
    if (["account_id", "description", "debit", "credit"].includes(name)) {
      return `jv-error-line-${index}-${name}`;
    }
  }
  if (group === "lines" && index) return `jv-error-line-${index}`;
  if (field === "lines") return "jv-error-lines";
  if (field === "financial_year_id") return "jv-error-financial-year";
  if (field === "entry_date") return "jv-error-entry-date";
  return `jv-error-${field.replace(/[^a-z0-9-]/gi, "-")}`;
}

function JournalLineEditor({
  index,
  line,
  companyAccount,
  isCompanyLine,
  parties,
  partiesLoading,
  receivableAccountId,
  payableAccountId,
  errors,
  disabled,
  onChange,
  onDuplicate,
  onRemove,
  canRemove,
  canDuplicate,
}: {
  index: number;
  line: JournalLineDraft;
  companyAccount?: JournalAccount;
  isCompanyLine: boolean;
  parties: Party[];
  partiesLoading: boolean;
  receivableAccountId?: string;
  payableAccountId?: string;
  errors: Record<string, string>;
  disabled: boolean;
  onChange: (patch: Partial<JournalLineDraft>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  canRemove: boolean;
  canDuplicate: boolean;
}) {
  const accountError = errors[`lines.${index}.account_id`];
  const lineError = errors[`lines.${index}`];
  const selectedParty = parties.find((party) => party.id === line.party_id);
  const selectedPartyRole =
    selectedParty?.type === "both"
      ? line.account_id === payableAccountId
        ? "vendor"
        : "customer"
      : selectedParty?.type;
  const selectedValue =
    line.party_id && selectedPartyRole
      ? `party-${selectedPartyRole}:${line.party_id}`
      : "";

  const rowClass =
    [
      isCompanyLine ? "is-locked" : "",
      accountError ||
        lineError ||
        errors[`lines.${index}.debit`] ||
        errors[`lines.${index}.credit`] ||
        errors[`lines.${index}.description`]
        ? "has-error"
        : "",
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  const selectParty = (value: string) => {
    if (!value.startsWith("party-")) return;
    const separator = value.indexOf(":", "party-".length);
    if (separator < 0) return;
    const role = value.slice("party-".length, separator);
    const partyId = value.slice(separator + 1);
    const accountId =
      role === "vendor" ? payableAccountId : receivableAccountId;
    if (!accountId || !partyId) return;
    onChange({ account_id: accountId, party_id: partyId });
  };

  return (
    <tr className={rowClass}>
      <td className="jv-line-no">{index + 1}</td>
      <td>
        <label className="jv-sr-only" htmlFor={`jv-party-${index}`}>
          {isCompanyLine ? "Company" : "Party"} for line {index + 1}
        </label>
        <select
          id={`jv-party-${index}`}
          value={
            isCompanyLine
              ? line.account_id || companyAccount?.id || ""
              : selectedValue
          }
          onChange={(event) => selectParty(event.currentTarget.value)}
          aria-invalid={Boolean(accountError || lineError)}
          aria-describedby={`jv-error-line-${index}-account_id jv-error-line-${index}`}
          disabled={disabled || isCompanyLine}
          required
        >
          {isCompanyLine ? (
            companyAccount ? (
              <option value={companyAccount.id}>{companyAccount.name}</option>
            ) : (
              <option value="">Company setup unavailable</option>
            )
          ) : (
            <>
              <option value="">Select customer or vendor</option>
              <optgroup label="Customers and vendors">
                {parties.flatMap((party) => [
                  (party.type === "customer" || party.type === "both") &&
                    receivableAccountId ? (
                    <option
                      key={`customer-${party.id}`}
                      value={`party-customer:${party.id}`}
                    >
                      {party.display_name} (Customer)
                    </option>
                  ) : null,
                  (party.type === "vendor" || party.type === "both") &&
                    payableAccountId ? (
                    <option
                      key={`vendor-${party.id}`}
                      value={`party-vendor:${party.id}`}
                    >
                      {party.display_name} (Vendor)
                    </option>
                  ) : null,
                ])}
                {partiesLoading ? (
                  <option value="" disabled>
                    Loading parties…
                  </option>
                ) : null}
              </optgroup>
            </>
          )}
        </select>
        <FieldError
          id={`jv-error-line-${index}-account_id`}
          message={accountError}
        />
        <FieldError id={`jv-error-line-${index}`} message={lineError} />
      </td>
      <td>
        <label className="jv-sr-only" htmlFor={`jv-description-${index}`}>
          Description for line {index + 1}
        </label>
        <input
          id={`jv-description-${index}`}
          value={line.description}
          placeholder="Description"
          maxLength={255}
          onChange={(event) =>
            onChange({ description: event.currentTarget.value })
          }
          aria-describedby={`jv-error-line-${index}-description`}
          disabled={disabled}
        />
        <FieldError
          id={`jv-error-line-${index}-description`}
          message={errors[`lines.${index}.description`]}
        />
      </td>
      <td className="jv-number-cell">
        <label className="jv-sr-only" htmlFor={`jv-debit-${index}`}>
          Debit for line {index + 1}
        </label>
        <input
          id={`jv-debit-${index}`}
          inputMode="decimal"
          placeholder="0.00"
          value={line.debit}
          onChange={(event) =>
            onChange(writeAmount(line, "debit", event.currentTarget.value))
          }
          aria-invalid={Boolean(errors[`lines.${index}.debit`])}
          aria-describedby={`jv-error-line-${index}-debit`}
          disabled={disabled}
        />
        <FieldError
          id={`jv-error-line-${index}-debit`}
          message={errors[`lines.${index}.debit`]}
        />
      </td>
      <td className="jv-number-cell">
        <label className="jv-sr-only" htmlFor={`jv-credit-${index}`}>
          Credit for line {index + 1}
        </label>
        <input
          id={`jv-credit-${index}`}
          inputMode="decimal"
          placeholder="0.00"
          value={line.credit}
          onChange={(event) =>
            onChange(writeAmount(line, "credit", event.currentTarget.value))
          }
          aria-invalid={Boolean(errors[`lines.${index}.credit`])}
          aria-describedby={`jv-error-line-${index}-credit`}
          disabled={disabled}
        />
        <FieldError
          id={`jv-error-line-${index}-credit`}
          message={errors[`lines.${index}.credit`]}
        />
      </td>
      <td className="jv-line-actions">
        <div className="jv-line-actions-inner">
          <button
            type="button"
            className="jv-icon-button"
            onClick={onDuplicate}
            disabled={disabled || isCompanyLine || !canDuplicate}
            aria-label={`Duplicate line ${index + 1}`}
            title="Duplicate line"
          >
            <JvIcon name="copy" />
          </button>
          <button
            type="button"
            className="jv-icon-button is-danger"
            onClick={onRemove}
            disabled={disabled || isCompanyLine || !canRemove}
            aria-label={`Remove line ${index + 1}`}
            title="Remove line"
          >
            <JvIcon name="trash" />
          </button>
        </div>
      </td>
    </tr>
  );
}

function ApprovalSummary({ approval }: { approval: JournalApproval }) {
  return (
    <dl className="jv-approval-summary">
      {approval.id ? (
        <>
          <dt>Request ID</dt>
          <dd>{approval.id}</dd>
        </>
      ) : null}
      <dt>Action</dt>
      <dd>{approval.action}</dd>
      <dt>Subject type</dt>
      <dd>{approval.subject_type}</dd>
      <dt>Subject ID</dt>
      <dd>{approval.subject_id}</dd>
      <dt>Status</dt>
      <dd>{approval.status}</dd>
    </dl>
  );
}

function DetailError({ error, back }: { error: PageError; back?: boolean }) {
  return (
    <div className="jv-alert is-error" role="alert">
      <p>{error.message}</p>
      {requestIdText(error.requestId, error.message)}
      {back ? <Link to="/accounting/journals">Back to vouchers</Link> : null}
    </div>
  );
}

export function JournalDetailPage({ companyId, permissions }: Props) {
  const canView = can("accounting.view", permissions);
  const canManage = can("accounting.manage", permissions);
  const canManageAttachmentRecords = can("sales.manage", permissions);
  const { source, error: sourceError } = useJournalSource();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<JournalDetail | null>(null);
  const [documents, setDocuments] = useState<JournalDetail["documents"]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState("");
  const [documentsBusy, setDocumentsBusy] = useState(false);
  const [documentsFeedback, setDocumentsFeedback] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [editingDocument, setEditingDocument] = useState<{
    id: string;
    title: string;
    file: File | null;
  } | null>(null);
  const [companyDetails, setCompanyDetails] = useState<{
    companyId: string;
    profile?: CompanyProfile;
    sellerSettings?: CompanySellerSettings;
    error?: string;
  } | null>(null);
  const [approval, setApproval] = useState<JournalApproval | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<PageError | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [pdfNotice, setPdfNotice] = useState("");
  const [documentAction, setDocumentAction] = useState<{
    id: string;
    action: "download" | "view";
  } | null>(null);
  const [documentPreview, setDocumentPreview] = useState<{
    title: string;
    fileName: string;
    type: "pdf" | "image" | "unsupported";
    url: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useRetryCountdown();
  const retryStart = retry.start;

  useEffect(() => {
    if (!documentPreview) return undefined;
    return () => URL.revokeObjectURL(documentPreview.url);
  }, [documentPreview]);

  useEffect(() => {
    if (!documentPreview) return undefined;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setDocumentPreview(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [documentPreview]);
  const currentCompanyDetails =
    companyDetails?.companyId === companyId ? companyDetails : null;
  const companyProfile = currentCompanyDetails?.profile ?? null;
  const sellerSettings = currentCompanyDetails?.sellerSettings ?? null;
  const companyDetailsLoading = canView && !currentCompanyDetails;
  const companyDetailsError = currentCompanyDetails?.error ?? "";

  const load = useCallback(
    (signal?: AbortSignal) => {
      if (!source || !canView) return Promise.resolve();
      return source
        .get(companyId, id, signal)
        .then(async (result) => {
          if (signal?.aborted) return;
          if (
            result.source_type?.trim().toLowerCase() === "payment" &&
            result.source_id
          ) {
            const paymentSource = await getPaymentDataSource();
            const payment = await paymentSource.get(
              companyId,
              result.source_id,
              signal,
            );
            if (signal?.aborted) return;
            if (payment.direction?.trim().toLowerCase() === "receipt") {
              navigate(
                `/money/receipts/${encodeURIComponent(result.source_id)}`,
                {
                  replace: true,
                },
              );
              return;
            }
          }
          setEntry(result);
          setDocumentsLoading(true);
          setDocumentsError("");
          void source
            .listDocuments(companyId, id, signal)
            .then((loadedDocuments) => {
              if (!signal?.aborted) {
                setDocuments(
                  loadedDocuments.filter(
                    (document) => !isGeneratedPdfDocument(document.title),
                  ),
                );
              }
            })
            .catch((caught: unknown) => {
              if (!signal?.aborted) {
                setDocumentsError(pageError(caught).message);
              }
            })
            .finally(() => {
              if (!signal?.aborted) setDocumentsLoading(false);
            });
        })
        .catch((caught: unknown) => {
          if (!signal?.aborted) {
            setError(pageError(caught));
            if (caught instanceof ApiError && caught.status === 429) {
              retryStart(caught.retryAfterSeconds ?? 0);
            }
          }
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [source, companyId, id, canView, navigate, retryStart],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, attempt]);

  const refreshDocuments = async () => {
    if (!source || !entry) return;
    setDocumentsLoading(true);
    setDocumentsError("");
    try {
      const loadedDocuments = await source.listDocuments(companyId, entry.id);
      setDocuments(
        loadedDocuments.filter(
          (document) => !isGeneratedPdfDocument(document.title),
        ),
      );
    } catch (caught) {
      setDocumentsError(pageError(caught).message);
    } finally {
      setDocumentsLoading(false);
    }
  };

  const addDocuments = async (files: File[]) => {
    if (
      !source ||
      !entry ||
      !canManage ||
      documentsBusy ||
      documentAction ||
      !files.length
    ) {
      return;
    }
    setDocumentsBusy(true);
    setDocumentsFeedback(null);
    const failures: string[] = [];
    let uploaded = 0;
    for (const file of files) {
      const fileError = journalDocumentFileError(file);
      if (fileError) {
        failures.push(`${file.name}: ${fileError}`);
        continue;
      }
      try {
        await source.uploadDocument(companyId, entry.id, file);
        uploaded += 1;
      } catch (caught) {
        failures.push(`${file.name}: ${pageError(caught).message}`);
      }
    }
    await refreshDocuments();
    if (failures.length) {
      setDocumentsFeedback({
        type: "error",
        message: `${uploaded ? `Uploaded ${uploaded} of ${files.length} files. ` : "No files were uploaded. "}Failed: ${failures.join(" ")}`,
      });
    } else {
      setDocumentsFeedback({
        type: "success",
        message: `${uploaded} ${uploaded === 1 ? "document" : "documents"} uploaded.`,
      });
    }
    setDocumentsBusy(false);
  };

  const replaceAttachment = async (
    document: NonNullable<JournalDetail["documents"]>[number],
  ) => {
    if (
      !source ||
      !entry ||
      !document.id ||
      !canManage ||
      !canManageAttachmentRecords ||
      documentsBusy ||
      documentAction ||
      !editingDocument ||
      editingDocument.id !== document.id ||
      !editingDocument.file
    ) {
      return;
    }
    const fileError = journalDocumentFileError(editingDocument.file);
    if (fileError) {
      setDocumentsFeedback({ type: "error", message: fileError });
      return;
    }
    const oldTitle = document.title?.trim();
    const fileName =
      document.file_name ??
      document.filename ??
      document.name ??
      "this attachment";
    if (
      !window.confirm(
        `Upload the replacement for "${oldTitle || fileName}" and then delete the existing attachment? If deletion is denied, both files will remain attached.`,
      )
    ) {
      return;
    }
    setDocumentsBusy(true);
    setDocumentsFeedback(null);
    try {
      await source.uploadDocument(
        companyId,
        entry.id,
        editingDocument.file,
        editingDocument.title,
      );
    } catch (caught) {
      setDocumentsFeedback({
        type: "error",
        message: `Could not upload the replacement: ${pageError(caught).message}`,
      });
      setDocumentsBusy(false);
      return;
    }
    try {
      await source.deleteDocument(companyId, document.id);
      setEditingDocument(null);
      setDocumentsFeedback({
        type: "success",
        message: "Supporting document replaced.",
      });
    } catch (caught) {
      setEditingDocument(null);
      setDocumentsFeedback({
        type: "error",
        message: `The replacement was uploaded, but the existing attachment could not be deleted: ${pageError(caught).message} Both files may now be attached.`,
      });
    }
    await refreshDocuments();
    setDocumentsBusy(false);
  };

  const removeAttachment = async (
    document: NonNullable<JournalDetail["documents"]>[number],
  ) => {
    if (
      !source ||
      !document.id ||
      !canManage ||
      !canManageAttachmentRecords ||
      documentsBusy ||
      documentAction
    ) {
      return;
    }
    const title =
      document.title?.trim() ||
      document.file_name ||
      document.filename ||
      document.name ||
      "this attachment";
    if (
      !window.confirm(
        `Delete "${title}"? This removes the attachment from the journal voucher.`,
      )
    ) {
      return;
    }
    setDocumentsBusy(true);
    setDocumentsFeedback(null);
    try {
      await source.deleteDocument(companyId, document.id);
      setEditingDocument(null);
      await refreshDocuments();
      setDocumentsFeedback({
        type: "success",
        message: "Supporting document deleted.",
      });
    } catch (caught) {
      setDocumentsFeedback({
        type: "error",
        message: `Could not delete the supporting document: ${pageError(caught).message}`,
      });
    } finally {
      setDocumentsBusy(false);
    }
  };

  useEffect(() => {
    if (!canView) return;

    const controller = new AbortController();
    const settings = getCompanySettingsDataSource();
    void Promise.all([
      settings.getProfile(companyId, controller.signal),
      settings.getSellerSettings(companyId, controller.signal),
    ])
      .then(([profile, seller]) => {
        if (controller.signal.aborted) return;
        setCompanyDetails({ companyId, profile, sellerSettings: seller });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setCompanyDetails({
            companyId,
            error: pageError(caught).message,
          });
        }
      });

    return () => controller.abort();
  }, [companyId, canView]);

  const totalsBalanced = useMemo(() => {
    if (!entry) return false;
    try {
      return compareMoney(entry.total_debit, entry.total_credit) === 0;
    } catch {
      return false;
    }
  }, [entry]);

  const postEntry = async () => {
    if (!source || !entry || busy || !canManage || entry.status !== "draft") {
      return;
    }
    if (!totalsBalanced) return;
    if (
      !window.confirm(
        "Posting assigns a voucher number, records the entry in the ledger and locks it. Issued vouchers cannot be edited or deleted.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await source.post(companyId, entry.id);
      setEntry(result.journal);
      if (result.responseStatus === 202) {
        setApproval(result.approval);
      } else {
        navigate(`/accounting/journals/${encodeURIComponent(entry.id)}`, {
          replace: true,
        });
      }
    } catch (caught) {
      setError(pageError(caught));
      if (caught instanceof ApiError && caught.status === 429) {
        retryStart(caught.retryAfterSeconds ?? 0);
      }
    } finally {
      setBusy(false);
    }
  };

  const deleteEntry = async () => {
    if (!source || !entry || busy || !canManage || entry.status !== "draft") {
      return;
    }
    if (
      !window.confirm(
        "Delete this draft journal voucher? This action cannot be undone.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await source.deleteDraft(companyId, entry.id);
      navigate("/accounting/journals", { replace: true });
    } catch (caught) {
      setError(pageError(caught));
      if (caught instanceof ApiError && caught.status === 429) {
        retryStart(caught.retryAfterSeconds ?? 0);
      }
    } finally {
      setBusy(false);
    }
  };

  const getVoucherPdfHtml = async () => {
    if (!entry || !companyProfile || !sellerSettings) return null;
    const vendorPartyIds = Array.from(
      new Set(
        entry.lines.flatMap((line) => {
          const isVendor =
            line.party?.type === "vendor" ||
            line.party?.type === "both" ||
            line.account?.type === "liability";
          const partyId = line.party_id ?? line.party?.id;
          return isVendor && partyId ? [partyId] : [];
        }),
      ),
    );
    const partyProfiles: Party[] = [];
    if (vendorPartyIds.length > 0) {
      const partySource = await getPartyDataSource();
      partyProfiles.push(
        ...(await Promise.all(
          vendorPartyIds.map((partyId) => partySource.get(companyId, partyId)),
        )),
      );
    }
    return buildJournalVoucherPdfHtml(
      entry,
      companySellerForPdf(companyProfile, sellerSettings),
      companyId,
      partyProfiles,
    );
  };

  const printVoucher = async () => {
    if (
      !entry ||
      pdfBusy ||
      printBusy ||
      companyDetailsLoading ||
      !companyProfile ||
      !sellerSettings
    ) {
      return;
    }
    setPrintBusy(true);
    setPdfError("");
    setPdfNotice("");
    try {
      const html = await getVoucherPdfHtml();
      if (!html) {
        throw new Error("Could not prepare the journal voucher for printing.");
      }
      await printHtmlDocument(html);
    } catch (caught) {
      setPdfError(
        getApiErrorMessage(
          caught,
          "Could not prepare the journal voucher for printing.",
        ),
      );
    } finally {
      setPrintBusy(false);
    }
  };

  const downloadAndUploadVoucher = async () => {
    if (
      !entry ||
      pdfBusy ||
      printBusy ||
      companyDetailsLoading ||
      !companyProfile ||
      !sellerSettings
    ) {
      return;
    }
    setPdfBusy(true);
    setPdfError("");
    setPdfNotice("");
    try {
      const html = await getVoucherPdfHtml();
      if (!html) {
        throw new Error("Could not prepare the journal voucher PDF.");
      }
      const pdf = await generateFrontendPdfBlob(html);
      await printHtmlDocument(html);
      const filename = pdfFilename(entry.document_number, "journal-voucher");
      const upload = await uploadGeneratedPdf(
        companyId,
        pdf,
        filename,
        "journal_voucher",
        entry.id,
      );
      setPdfNotice(
        upload.emailSent
          ? "Journal voucher PDF uploaded and emailed."
          : "PDF uploaded; no email was sent because no recipient is available",
      );
    } catch (caught) {
      setPdfError(
        getApiErrorMessage(
          caught,
          "Could not generate or upload journal voucher PDF.",
        ),
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const downloadAttachment = async (
    document: NonNullable<JournalDetail["documents"]>[number],
  ) => {
    if (!document.id || documentAction) return;
    setDocumentAction({ id: document.id, action: "download" });
    setDocumentsError("");
    try {
      const pdf = await downloadSavedDocument(companyId, document.id);
      const originalName =
        document.file_name ??
        document.filename ??
        document.name ??
        "journal-voucher.pdf";
      const filename =
        document.mime_type === "application/pdf" ||
          originalName.toLowerCase().endsWith(".pdf")
          ? pdfFilename(entry?.document_number, "journal-voucher")
          : originalName;
      downloadFrontendPdf(pdf, filename);
    } catch (caught) {
      setDocumentsError(pageError(caught).message);
    } finally {
      setDocumentAction(null);
    }
  };

  const viewAttachment = async (
    document: NonNullable<JournalDetail["documents"]>[number],
  ) => {
    if (!document.id || documentAction) return;
    setDocumentAction({ id: document.id, action: "view" });
    setDocumentsError("");
    try {
      const blob = await downloadSavedDocument(companyId, document.id);
      const fileName =
        document.file_name ??
        document.filename ??
        document.name ??
        "journal-voucher-document";
      const mimeType = (document.mime_type || blob.type).toLowerCase();
      const isPdf =
        mimeType === "application/pdf" ||
        fileName.toLowerCase().endsWith(".pdf");
      const isImage =
        mimeType.startsWith("image/") || /\.(?:jpe?g|png)$/i.test(fileName);
      setDocumentPreview({
        title: document.title?.trim() || fileName,
        fileName,
        type: isPdf ? "pdf" : isImage ? "image" : "unsupported",
        url: URL.createObjectURL(blob),
      });
    } catch (caught) {
      setDocumentsError(pageError(caught).message);
    } finally {
      setDocumentAction(null);
    }
  };

  if (!canView) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-warning" role="alert">
          You do not have permission to view journal vouchers.
        </div>
      </section>
    );
  }
  if (sourceError) {
    return (
      <section className="journal-vouchers">
        <div className="jv-alert is-error" role="alert">
          {sourceError}
        </div>
      </section>
    );
  }
  if (loading) {
    return <JournalPageSkeleton variant="detail" />;
  }
  if (error) {
    return (
      <section className="journal-vouchers">
        <DetailError
          error={error}
          back={error.status === 404 || error.status === 403}
        />
        {error.status === 429 && retryNotice(retry)}
        {error.status === 429 && retry.remaining === 0 ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setLoading(true);
              setError(null);
              setAttempt((current) => current + 1);
            }}
          >
            Retry
          </button>
        ) : null}
      </section>
    );
  }
  if (!entry) return null;

  const detailBalance = entry.status === "draft" && !totalsBalanced;
  return (
    <section className="journal-vouchers">
      <div className="jv-page-heading jv-detail-head">
        <div className="jv-entry-title">
          <nav className="jv-crumbs" aria-label="Breadcrumb">
            <Link to="/accounting/journals">Journal vouchers</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Voucher</span>
          </nav>
          <div className="jv-entry-title-row">
            <h2>{entry.document_number ?? "Draft"}</h2>
            {statusChip(entry.status)}
          </div>
        </div>
        <div className="jv-detail-actions">
          {entry.status === "draft" && canManage && !approval ? (
            <>
              <Link
                className="secondary-button"
                to={`/accounting/journals/${encodeURIComponent(entry.id)}/edit`}
              >
                Edit draft
              </Link>
              <button
                type="button"
                className="primary-button"
                onClick={() => void postEntry()}
                disabled={!totalsBalanced || busy || retry.remaining > 0}
              >
                Post voucher
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => void deleteEntry()}
                disabled={busy || retry.remaining > 0}
              >
                Delete draft
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="secondary-button jv-no-print"
            onClick={() => void printVoucher()}
            disabled={
              printBusy ||
              pdfBusy ||
              companyDetailsLoading ||
              !companyProfile ||
              !sellerSettings
            }
          >
            {printBusy
              ? "Preparing PDF…"
              : companyDetailsLoading
                ? "Loading company details…"
                : "Print voucher"}
          </button>
          <button
            type="button"
            className="secondary-button jv-no-print"
            onClick={() => void downloadAndUploadVoucher()}
            disabled={
              pdfBusy ||
              printBusy ||
              companyDetailsLoading ||
              !companyProfile ||
              !sellerSettings
            }
          >
            {pdfBusy
              ? "Preparing PDF…"
              : companyDetailsLoading
                ? "Loading company details…"
                : "Download PDF"}
          </button>
        </div>
        {companyDetailsError ? (
          <div className="jv-alert is-error" role="alert">
            Could not load company details for the voucher:{" "}
            {companyDetailsError}
          </div>
        ) : null}
      </div>
      {pdfError ? (
        <div className="jv-alert is-error" role="alert">
          {pdfError}
        </div>
      ) : null}
      {pdfNotice ? (
        <div className="jv-alert is-info" role="status">
          {pdfNotice}
        </div>
      ) : null}
      {approval?.status === "pending" ? (
        <div className="jv-alert is-info" role="status">
          <strong>Submitted for approval</strong>
          <p>
            This voucher remains a draft and has not been posted to the ledger.
          </p>
          <ApprovalSummary approval={approval} />
        </div>
      ) : null}
      {detailBalance ? (
        <div className="jv-alert is-warning" role="status">
          This saved draft is not balanced. Edit the voucher before posting.
        </div>
      ) : null}
      {error ? <DetailError error={error} /> : null}
      {retry.remaining ? retryNotice(retry) : null}

      <article className="jv-voucher-sheet">
        {companyProfile ? (
          <section className="jv-print-company" aria-label="Company details">
            <div className="jv-print-company-heading">
              {sellerSettings?.logo_data_uri ? (
                <img
                  src={sellerSettings.logo_data_uri}
                  alt=""
                  aria-hidden="true"
                />
              ) : null}
              <div>
                <h2>{companyProfile.legal_name}</h2>
                {companyProfile.trade_name &&
                  companyProfile.trade_name !== companyProfile.legal_name ? (
                  <p>Trading as {companyProfile.trade_name}</p>
                ) : null}
                {companyAddressText(companyProfile) ? (
                  <p className="jv-print-company-address">
                    {companyAddressText(companyProfile)}
                  </p>
                ) : null}
              </div>
            </div>
            <dl className="jv-print-company-facts">
              {companyProfile.gstin ? (
                <div>
                  <dt>GSTIN</dt>
                  <dd>{companyProfile.gstin}</dd>
                </div>
              ) : null}
              {companyProfile.pan ? (
                <div>
                  <dt>PAN</dt>
                  <dd>{companyProfile.pan}</dd>
                </div>
              ) : null}
              {companyProfile.company_code ? (
                <div>
                  <dt>Company code</dt>
                  <dd>{companyProfile.company_code}</dd>
                </div>
              ) : null}
              {companyProfile.email ? (
                <div>
                  <dt>Email</dt>
                  <dd>{companyProfile.email}</dd>
                </div>
              ) : null}
              {companyProfile.phone ? (
                <div>
                  <dt>Phone</dt>
                  <dd>{companyProfile.phone}</dd>
                </div>
              ) : null}
              {companyProfile.website ? (
                <div>
                  <dt>Website</dt>
                  <dd>{companyProfile.website}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}
        <header className="jv-voucher-header">
          <div>
            <p className="jv-eyebrow">Journal voucher</p>
            <h3>{entry.document_number ?? "Draft"}</h3>
          </div>
          {statusChip(entry.status)}
          {entry.status === "posted" ? (
            <span className="jv-status is-posted jv-print-issued">Issued</span>
          ) : null}
        </header>
        <dl className="jv-voucher-meta">
          <div>
            <dt>Voucher name</dt>
            <dd>{entry.name || "—"}</dd>
          </div>
          <div>
            <dt>Entry date</dt>
            <dd>{formatJournalDate(entry.entry_date)}</dd>
          </div>
          <div>
            <dt>Financial year</dt>
            <dd>{entry.financial_year?.name ?? "—"}</dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd>{entry.reference || "—"}</dd>
          </div>
          <div>
            <dt>Payment method</dt>
            <dd>{storedPaymentMethodLabel(entry.payment_method)}</dd>
          </div>
          <div className="jv-voucher-narration">
            <dt>Narration</dt>
            <dd>{entry.narration}</dd>
          </div>
        </dl>
        <div className="jv-table-wrap">
          <table className="jv-table">
            <thead>
              <tr>
                <th scope="col" className="jv-col-no">
                  #
                </th>
                <th scope="col">Party / Company</th>
                <th scope="col">Description</th>
                <th scope="col" className="jv-number-cell">
                  Debit
                </th>
                <th scope="col" className="jv-number-cell">
                  Credit
                </th>
              </tr>
            </thead>
            <tbody>
              {entry.lines.map((line, index) => {
                const partyDisplayName =
                  line.party?.display_name?.trim() ||
                  (line.party_id
                    ? line.display_account_name?.trim()
                    : undefined);
                return (
                  <tr key={line.id ?? `${line.account_id}-${index}`}>
                    <td>{line.line_number ?? index + 1}</td>
                    <td>
                      {partyDisplayName ||
                        (index === 0
                          ? (companyProfile?.legal_name ??
                            companyProfile?.trade_name ??
                            "Company")
                          : "—")}
                    </td>
                    <td>{line.description || "—"}</td>
                    <td
                      className={`jv-number-cell${isZeroAmount(line.debit) ? " jv-zero" : ""}`}
                    >
                      {formatIndianRupees(line.debit)}
                    </td>
                    <td
                      className={`jv-number-cell${isZeroAmount(line.credit) ? " jv-zero" : ""}`}
                    >
                      {formatIndianRupees(line.credit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Total
                </th>
                <th className="jv-number-cell">
                  {formatIndianRupees(entry.total_debit)}
                </th>
                <th className="jv-number-cell">
                  {formatIndianRupees(entry.total_credit)}
                </th>
              </tr>
            </tfoot>
          </table>
        </div>
        <dl className="jv-voucher-audit">
          <div>
            <dt>Created by</dt>
            <dd>{entry.creator?.name ?? "—"}</dd>
          </div>
          <div>
            <dt>Created at</dt>
            <dd>{fullDateTime(entry.created_at)}</dd>
          </div>
          {entry.status === "posted" ? (
            <>
              <div>
                <dt>Issued by</dt>
                <dd>{entry.poster?.name ?? "—"}</dd>
              </div>
              <div>
                <dt>Issued at</dt>
                <dd>{fullDateTime(entry.posted_at)}</dd>
              </div>
            </>
          ) : null}
        </dl>
        <p className="jv-server-authority">
          Amounts are as recorded by the server.
        </p>
        <footer className="jv-print-footer">
          <span>Powered by</span>
          <img src="/centrica-one-logo.png" alt="Centrica One" />
          <span className="jv-print-footer-document">
            {entry.document_number ?? "Draft"}
          </span>
        </footer>
      </article>
      <section
        className="jv-card jv-no-print jv-supporting-documents"
        aria-labelledby="jv-documents-heading"
      >
        <div className="jv-section-heading">
          <div>
            <h3 id="jv-documents-heading">Supporting documents</h3>
            <p>Files attached to this journal voucher.</p>
          </div>
          {!documentsLoading && !documentsError && documents?.length ? (
            <span className="jv-document-count">
              {documents.length}{" "}
              {documents.length === 1 ? "attachment" : "attachments"}
            </span>
          ) : null}
        </div>
        {canManage ? (
          <div className="jv-document-upload-actions">
            <label
              className={`secondary-button jv-document-upload-button${documentsBusy ? " is-disabled" : ""}`}
            >
              <span>{documentsBusy ? "Working…" : "Add documents"}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                multiple
                aria-label="Add supporting documents"
                disabled={documentsBusy || documentAction !== null}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  void addDocuments(files);
                }}
              />
            </label>
            <label
              className={`secondary-button jv-document-upload-button${documentsBusy ? " is-disabled" : ""}`}
            >
              <span>Take photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                aria-label="Take supporting document photo"
                disabled={documentsBusy || documentAction !== null}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  void addDocuments(files);
                }}
              />
            </label>
          </div>
        ) : null}
        {canManage && !canManageAttachmentRecords ? (
          <p className="jv-document-permission-note">
            Replacing or deleting an existing attachment requires{" "}
            <code>sales.manage</code> permission. New uploads remain available.
          </p>
        ) : null}
        {documentsFeedback ? (
          <div
            className={`jv-alert ${documentsFeedback.type === "error" ? "is-error" : "is-success"}`}
            role={documentsFeedback.type === "error" ? "alert" : "status"}
          >
            {documentsFeedback.message}
          </div>
        ) : null}
        {documentsLoading ? (
          <p role="status">Loading attachments…</p>
        ) : documentsError ? (
          <div className="jv-alert is-error" role="alert">
            Could not load journal attachments: {documentsError}
          </div>
        ) : documents?.length ? (
          <ul className="jv-document-list">
            {documents.map((document, index) => {
              const fileName =
                document.file_name ??
                document.filename ??
                document.name ??
                `Attachment ${index + 1}`;
              const title = document.title?.trim() || fileName;
              const activeEditingDocument =
                editingDocument?.id === document.id ? editingDocument : null;
              return (
                <li
                  key={document.id ?? `${fileName}-${index}`}
                  className="jv-document-row"
                >
                  <div className="jv-document-summary">
                    <span className="jv-document-icon" aria-hidden="true">
                      <svg viewBox="0 0 20 20" focusable="false">
                        <path d="M5 2.5h6l4 4v11H5z" />
                        <path d="M11 2.5v4h4M7.5 10h5M7.5 13h5" />
                      </svg>
                    </span>
                    <span className="jv-document-copy">
                      <strong title={title}>{title}</strong>
                      {title !== fileName ? <small>{fileName}</small> : null}
                    </span>
                  </div>
                  <div className="jv-document-actions">
                    {document.size !== undefined ? (
                      <span className="jv-document-size">
                        {Math.ceil(document.size / 1024)} KB
                      </span>
                    ) : null}
                    {document.id ? (
                      <>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => void viewAttachment(document)}
                          disabled={documentAction !== null || documentsBusy}
                        >
                          {documentAction?.id === document.id &&
                            documentAction.action === "view"
                            ? "Opening…"
                            : "View"}
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => void downloadAttachment(document)}
                          disabled={documentAction !== null || documentsBusy}
                        >
                          {documentAction?.id === document.id &&
                            documentAction.action === "download"
                            ? "Downloading…"
                            : "Download"}
                        </button>
                        {canManage && canManageAttachmentRecords ? (
                          <>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => {
                                setDocumentsFeedback(null);
                                setEditingDocument({
                                  id: document.id!,
                                  title: document.title?.trim() || fileName,
                                  file: null,
                                });
                              }}
                              disabled={
                                documentsBusy || documentAction !== null
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => void removeAttachment(document)}
                              disabled={
                                documentsBusy || documentAction !== null
                              }
                            >
                              {documentsBusy ? "Working…" : "Delete"}
                            </button>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  {activeEditingDocument ? (
                    <div className="jv-document-editor">
                      <label>
                        <span>Document title</span>
                        <input
                          value={activeEditingDocument.title}
                          maxLength={255}
                          onChange={(event) => {
                            const nextTitle = event.currentTarget.value;
                            setEditingDocument((current) =>
                              current && current.id === document.id
                                ? { ...current, title: nextTitle }
                                : current,
                            );
                          }}
                          disabled={documentsBusy}
                        />
                      </label>
                      <label>
                        <span>Replacement file</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          aria-label={`Replacement file for ${title}`}
                          onChange={(event) => {
                            const file = event.currentTarget.files?.[0] ?? null;
                            event.currentTarget.value = "";
                            if (!file) return;
                            const fileError = journalDocumentFileError(file);
                            setDocumentsFeedback(
                              fileError
                                ? {
                                  type: "error",
                                  message: `${file.name}: ${fileError}`,
                                }
                                : null,
                            );
                            setEditingDocument((current) =>
                              current && current.id === document.id
                                ? { ...current, file: fileError ? null : file }
                                : current,
                            );
                          }}
                          disabled={documentsBusy}
                        />
                        {activeEditingDocument.file ? (
                          <small>
                            Selected: {activeEditingDocument.file.name} (
                            {Math.ceil(activeEditingDocument.file.size / 1024)}{" "}
                            KB)
                          </small>
                        ) : (
                          <small>Select a replacement file to continue.</small>
                        )}
                      </label>
                      <div className="jv-document-editor-actions">
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => void replaceAttachment(document)}
                          disabled={
                            !activeEditingDocument.file ||
                            documentsBusy ||
                            documentAction !== null
                          }
                        >
                          Replace attachment
                        </button>
                        <button
                          type="button"
                          className="cancel-button"
                          onClick={() => setEditingDocument(null)}
                          disabled={documentsBusy}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p>No supporting documents attached.</p>
        )}
      </section>
      {documentPreview ? (
        <div
          className="jv-document-preview-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDocumentPreview(null);
            }
          }}
        >
          <section
            className="jv-document-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jv-document-preview-title"
          >
            <header className="jv-document-preview-header">
              <div>
                <h3 id="jv-document-preview-title">{documentPreview.title}</h3>
                <p>{documentPreview.fileName}</p>
              </div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDocumentPreview(null)}
                aria-label="Close document preview"
              >
                Close
              </button>
            </header>
            <div className="jv-document-preview-content">
              {documentPreview.type === "pdf" ? (
                <iframe
                  title={`Preview of ${documentPreview.fileName}`}
                  src={documentPreview.url}
                />
              ) : documentPreview.type === "image" ? (
                <img
                  src={documentPreview.url}
                  alt={`Preview of ${documentPreview.fileName}`}
                />
              ) : (
                <p role="status">
                  Preview is unavailable for this file. Download it to view.
                </p>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
