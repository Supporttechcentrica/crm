import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { can, type Permission } from "../../shared/permissions";
import { FinancePagination } from "../../shared/components/FinancePagination";
import {
  getGstDetails,
  getPartyDataSource,
  getStates,
  type GstRegistrationDetails,
  type PartySort,
  type StateOption,
} from "./partyDataSource";
import {
  getPartyDocumentsDataSource,
  type PendingSummary,
} from "./partyDocumentsDataSource";
import { MockModeBanner } from "./MockModeBanner";
import {
  getSalesDataSource,
  type SalesDocument,
} from "../sales/salesDataSource";
import {
  getPaymentDataSource,
  type OutstandingRow,
  type Payment,
} from "../payments/paymentDataSource";
import {
  getJournalDataSource,
  type PartyJournalTransaction,
} from "../accounting/journalDataSource";
import { PartyDocumentsSection } from "./PartyDocumentsSection";
import {
  addMoney,
  compareMoney,
  formatIndianRupees,
  subtractMoney,
} from "../../shared/lib/money";
import type {
  Party,
  PartyAddress,
  PartyType,
  SecurityAdvanceInput,
} from "./types";
import "./masters.css";
import "../../shared/styles/financeTables.css";

type Props = { permissions: Permission[]; companyId: string };
type PartyKind = "customer" | "vendor";
type SecurityAdvanceValidationErrors = Partial<
  Record<keyof SecurityAdvanceInput, string>
>;
const positiveSecurityAdvanceAmount = /^(?=.*[1-9])\d+(?:\.\d{1,2})?$/;
const partySortOptions: Array<{ value: PartySort; label: string }> = [
  { value: "latest", label: "Latest" },
  { value: "oldest", label: "Oldest" },
  { value: "ascending", label: "Ascending" },
  { value: "descending", label: "Descending" },
];

function isPartySort(value: string | null): value is PartySort {
  return partySortOptions.some((option) => option.value === value);
}

function statusLabel(active: boolean) {
  return active ? "Active" : "Archived";
}

function typeLabel(type: PartyType) {
  return type === "both"
    ? "Customer and Vendor"
    : type === "customer"
      ? "Customer"
      : "Vendor";
}

function partyRoleFromLocation(state: unknown): PartyKind | undefined {
  if (
    state &&
    typeof state === "object" &&
    "partyRole" in state &&
    (state.partyRole === "customer" || state.partyRole === "vendor")
  ) {
    return state.partyRole;
  }
  return undefined;
}

function validateSecurityAdvance(
  input: SecurityAdvanceInput,
): SecurityAdvanceValidationErrors {
  const errors: SecurityAdvanceValidationErrors = {};
  if (!positiveSecurityAdvanceAmount.test(input.amount)) {
    errors.amount = "Enter a positive amount with up to 2 decimal places.";
  }
  if (input.from_date && input.till_date && input.till_date < input.from_date) {
    errors.till_date = "Till Date must be on or after From Date.";
  }
  return errors;
}

function partyInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (
    parts[0].charAt(0) +
    (parts.length > 1 ? parts[parts.length - 1].charAt(0) : "")
  ).toUpperCase();
}

function PartyActionIcon({ name }: { name: "view" | "edit" | "delete" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === "view" ? (
        <>
          <path d="M2 12c2.8-3.8 6.3-6 10-6s7.2 2.2 10 6c-2.8 3.8-6.3 6-10 6s-7.2-2.2-10-6z" />
          <circle cx="12" cy="12" r="5.1" />
          <circle cx="12" cy="12" r="2.3" />
        </>
      ) : name === "edit" ? (
        <>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </>
      ) : (
        <>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="m19 6-1 14H6L5 6" />
          <path d="M10 11v5M14 11v5" />
        </>
      )}
    </svg>
  );
}

function usePartyNotice() {
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState(() => {
    const state = location.state;
    return state &&
      typeof state === "object" &&
      "partyNotice" in state &&
      typeof state.partyNotice === "string"
      ? state.partyNotice
      : "";
  });
  const consumedLocationKey = useRef("");

  useEffect(() => {
    if (consumedLocationKey.current === location.key) return;
    const state = location.state;
    if (
      !state ||
      typeof state !== "object" ||
      !("partyNotice" in state) ||
      typeof state.partyNotice !== "string"
    ) {
      return;
    }

    consumedLocationKey.current = location.key;
    const preservedState =
      "partyRole" in state &&
      (state.partyRole === "customer" || state.partyRole === "vendor")
        ? { partyRole: state.partyRole }
        : null;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: preservedState,
    });
  }, [
    location.hash,
    location.key,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ]);

  return [notice, setNotice] as const;
}

export function PartyCreateDrawer({
  companyId,
  permissions,
  defaultType,
  description,
  onClose,
  onCreated,
}: {
  companyId: string;
  permissions: Permission[];
  defaultType: PartyKind;
  description: string;
  onClose: () => void;
  onCreated: (party: Party) => void;
}) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerTitle = `Create ${defaultType}`;
  const titleId = `party-create-drawer-title-${defaultType}`;

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        drawerRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="party-create-drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={drawerRef}
        className="party-create-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="party-create-drawer-header">
          <div>
            <h2 id={titleId}>{drawerTitle}</h2>
            <p>{description}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={`Close ${drawerTitle.toLowerCase()}`}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="party-create-drawer-body">
          <PartyFormPage
            key={`${companyId}-${defaultType}`}
            companyId={companyId}
            permissions={permissions}
            defaultType={defaultType}
            embedded
            onCancel={onClose}
            onCreated={onCreated}
          />
        </div>
      </section>
    </div>,
    document.body,
  );
}

function partyError(error: unknown) {
  const message = getApiErrorMessage(
    error,
    "The request could not be completed.",
  );
  return error instanceof ApiError &&
    error.requestId &&
    !message.includes(`Request ID: ${error.requestId}`)
    ? `${message} Request ID: ${error.requestId}`
    : message;
}

type CursorPage<T> = {
  data: T[];
  next_cursor?: string | null;
  next?: string | null;
};

type AmountSummary = { total: string; count: number };
type PaymentSummary = AmountSummary & {
  advanceTotal: string | null;
  advanceCount: number;
  unavailableAdvanceCount: number;
};
type BalanceSummary = {
  total: string;
  count: number;
  overdueTotal: string;
  overdueCount: number;
};
type PartyActivity = {
  sales: AmountSummary | null;
  receipts: AmountSummary | null;
  receivables: BalanceSummary | null;
  supplierPayments: PaymentSummary | null;
  payables: BalanceSummary | null;
  restricted: boolean;
};
type PartyPaymentDirection = "receipt" | "payment";
type PartyPaymentHistoryState = {
  key: string;
  records: Partial<Record<PartyPaymentDirection, Payment[]>>;
  loading: Record<PartyPaymentDirection, boolean>;
  errors: Partial<Record<PartyPaymentDirection, string>>;
};
type PartyJournalHistoryState = {
  key: string;
  records: PartyJournalTransaction[] | null;
  loading: boolean;
  error: string;
};

async function readAllPages<T>(
  loadPage: (cursor?: string) => Promise<CursorPage<T>>,
  signal: AbortSignal,
): Promise<T[]> {
  const rows: T[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  while (!signal.aborted) {
    const page = await loadPage(cursor);
    rows.push(...page.data);
    const nextCursor = page.next_cursor ?? page.next ?? null;
    if (!nextCursor) return rows;
    if (seenCursors.has(nextCursor)) {
      throw new Error(
        "The server repeated a cursor while loading party activity.",
      );
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return rows;
}

function assertPartyMatch(recordPartyId: string | undefined, partyId: string) {
  if (recordPartyId !== partyId) {
    throw new Error(
      "The server returned activity that does not belong to the selected party.",
    );
  }
}

function requiredAmount(value: string | null | undefined, label: string) {
  if (value === null || value === undefined) {
    throw new Error(`The server omitted the ${label} needed for party totals.`);
  }
  return value;
}

function matchingPayments(
  rows: Payment[],
  partyId: string,
  direction: "receipt" | "payment",
): Payment[] {
  return rows.filter((row) => {
    assertPartyMatch(row.party_id ?? row.party?.id, partyId);
    return (
      (row.direction === undefined || row.direction === direction) &&
      (row.status === undefined || row.status === "posted")
    );
  });
}

function summarizePayments(
  rows: Payment[],
  partyId: string,
  direction: "receipt" | "payment",
): AmountSummary {
  const matchingRows = matchingPayments(rows, partyId, direction);
  return {
    total: addMoney(
      ...matchingRows.map((row) =>
        requiredAmount(row.amount, "payment amount"),
      ),
    ),
    count: matchingRows.length,
  };
}

function summarizeSupplierPayments(
  rows: Payment[],
  partyId: string,
): PaymentSummary {
  const matchingRows = matchingPayments(rows, partyId, "payment");
  const advanceAmounts = matchingRows.map((row) => {
    const advance =
      row.unallocated_amount ??
      (row.allocated_amount !== undefined
        ? subtractMoney(
            requiredAmount(row.amount, "payment amount"),
            row.allocated_amount,
          )
        : (row.allocations ?? []).length
          ? subtractMoney(
              requiredAmount(row.amount, "payment amount"),
              addMoney(
                ...(row.allocations ?? []).map((allocation) =>
                  requiredAmount(
                    allocation.amount,
                    "payment allocation amount",
                  ),
                ),
              ),
            )
          : null);
    if (advance !== null && compareMoney(advance, "0.00") < 0) {
      throw new Error(
        "The server returned a negative unallocated payment balance.",
      );
    }
    return advance;
  });
  const knownAdvances = advanceAmounts.filter(
    (amount): amount is string => amount !== null,
  );
  const unavailableAdvanceCount = advanceAmounts.length - knownAdvances.length;
  return {
    total: addMoney(
      ...matchingRows.map((row) =>
        requiredAmount(row.amount, "payment amount"),
      ),
    ),
    count: matchingRows.length,
    advanceTotal:
      unavailableAdvanceCount === 0 ? addMoney(...knownAdvances) : null,
    advanceCount: knownAdvances.filter(
      (amount) => compareMoney(amount, "0.00") > 0,
    ).length,
    unavailableAdvanceCount,
  };
}

function outstandingBalance(row: OutstandingRow) {
  if (row.balance !== undefined) return row.balance;
  return subtractMoney(
    requiredAmount(row.grand_total ?? row.total, "invoice total"),
    requiredAmount(row.paid_amount, "invoice paid amount"),
  );
}

function isOverdue(row: OutstandingRow, asOfDate: string) {
  if (row.days_overdue !== undefined) return row.days_overdue > 0;
  const dueDate = row.due_date ?? row.document_date ?? row.invoice_date;
  return Boolean(dueDate && dueDate.slice(0, 10) < asOfDate);
}

function summarizeOutstanding(
  rows: OutstandingRow[],
  partyId: string,
  asOfDate: string,
): BalanceSummary {
  const balances = rows.map((row) => {
    assertPartyMatch(row.party_id ?? row.party?.id, partyId);
    return { row, balance: outstandingBalance(row) };
  });
  const openBalances = balances.filter(
    ({ balance }) => compareMoney(balance, "0.00") > 0,
  );
  const overdueBalances = openBalances.filter(({ row }) =>
    isOverdue(row, asOfDate),
  );
  return {
    total: addMoney(...openBalances.map(({ balance }) => balance)),
    count: openBalances.length,
    overdueTotal: addMoney(...overdueBalances.map(({ balance }) => balance)),
    overdueCount: overdueBalances.length,
  };
}

async function loadPartyActivity(
  companyId: string,
  party: Party,
  permissions: Permission[],
  signal: AbortSignal,
): Promise<PartyActivity> {
  const customer = party.type === "customer" || party.type === "both";
  const vendor = party.type === "vendor" || party.type === "both";
  const canViewSales = can("sales.view", permissions);
  const canViewPurchases = can("purchase.view", permissions);
  const canViewPayments = can("payment.view", permissions);
  const loadSales = customer && canViewSales;
  const loadReceivables = customer && canViewSales && canViewPayments;
  const loadPayables = vendor && canViewPurchases && canViewPayments;
  const loadPayments = (customer || vendor) && canViewPayments;
  const salesSource = loadSales ? await getSalesDataSource() : null;
  const paymentSource = loadPayments ? await getPaymentDataSource() : null;
  const asOfDate = new Date().toISOString().slice(0, 10);

  const salesRequest: Promise<SalesDocument[] | null> = salesSource
    ? readAllPages(
        (cursor) =>
          salesSource.list(
            companyId,
            {
              document_type: "sales_invoice",
              status: "issued",
              party_id: party.id,
              per_page: 100,
              cursor,
            },
            signal,
          ),
        signal,
      )
    : Promise.resolve(null);
  const receiptRequest: Promise<Payment[] | null> =
    customer && paymentSource
      ? readAllPages(
          (cursor) =>
            paymentSource.list(
              companyId,
              {
                direction: "receipt",
                party_id: party.id,
                status: "posted",
                per_page: "100",
                cursor,
              },
              signal,
            ),
          signal,
        )
      : Promise.resolve(null);
  const supplierPaymentRequest: Promise<Payment[] | null> =
    vendor && paymentSource
      ? readAllPages(
          (cursor) =>
            paymentSource.list(
              companyId,
              {
                direction: "payment",
                party_id: party.id,
                status: "posted",
                per_page: "100",
                cursor,
              },
              signal,
            ),
          signal,
        )
      : Promise.resolve(null);
  const receivableRequest: Promise<OutstandingRow[] | null> =
    loadReceivables && paymentSource
      ? readAllPages(
          (cursor) =>
            paymentSource.outstanding(
              companyId,
              {
                direction: "receivable",
                party_id: party.id,
                as_of_date: asOfDate,
                per_page: "100",
                cursor,
              },
              signal,
            ),
          signal,
        )
      : Promise.resolve(null);
  const payableRequest: Promise<OutstandingRow[] | null> =
    loadPayables && paymentSource
      ? readAllPages(
          (cursor) =>
            paymentSource.outstanding(
              companyId,
              {
                direction: "payable",
                party_id: party.id,
                as_of_date: asOfDate,
                per_page: "100",
                cursor,
              },
              signal,
            ),
          signal,
        )
      : Promise.resolve(null);

  const [sales, receipts, supplierPayments, receivables, payables] =
    await Promise.all([
      salesRequest,
      receiptRequest,
      supplierPaymentRequest,
      receivableRequest,
      payableRequest,
    ]);

  const issuedSales = sales?.filter((row) => {
    assertPartyMatch(row.party_id, party.id);
    return row.document_type === "sales_invoice" && row.status === "issued";
  });

  return {
    sales:
      issuedSales === undefined
        ? null
        : {
            total: addMoney(
              ...issuedSales.map((row) =>
                requiredAmount(
                  row.totals?.grand_total ?? row.totals?.total,
                  "invoice total",
                ),
              ),
            ),
            count: issuedSales.length,
          },
    receipts:
      receipts === null
        ? null
        : summarizePayments(receipts, party.id, "receipt"),
    receivables:
      receivables === null
        ? null
        : summarizeOutstanding(receivables, party.id, asOfDate),
    supplierPayments:
      supplierPayments === null
        ? null
        : summarizeSupplierPayments(supplierPayments, party.id),
    payables:
      payables === null
        ? null
        : summarizeOutstanding(payables, party.id, asOfDate),
    restricted:
      (customer && (!canViewSales || !canViewPayments)) ||
      (vendor && (!canViewPurchases || !canViewPayments)),
  };
}

function addressLines(address: PartyAddress, states: StateOption[]) {
  const state =
    states.find((option) => option.code === address.state_code)?.name ??
    address.state_code;
  const country = address.country === "IN" ? "India" : address.country?.trim();
  return [
    address.address_line1,
    address.address_line2,
    [address.city, state, address.postal_code].filter(Boolean).join(", "),
    country,
  ].filter((line): line is string => Boolean(line?.trim()));
}

function PartyMetric({
  label,
  amount,
  detail,
}: {
  label: string;
  amount: string | null;
  detail?: string;
}) {
  return (
    <article
      className={`party-metric${/overdue/i.test(label) ? " is-overdue" : ""}`}
    >
      <h3>{label}</h3>
      <strong>{amount === null ? "—" : formatIndianRupees(amount)}</strong>
      {detail ? <p>{detail}</p> : null}
    </article>
  );
}

function summaryAmount(value: string | number | null | undefined) {
  return value === null || value === undefined ? null : String(value);
}

function VendorFinancialOverview({
  summary,
  permissions,
}: {
  summary: PendingSummary;
  permissions: Permission[];
}) {
  const canViewPurchases = can("purchase.view", permissions);
  const canViewPayments = can("payment.view", permissions);
  const hasActivity = canViewPayments;
  const restricted = !canViewPurchases || !canViewPayments;
  const paymentTotal = summaryAmount(summary.financial_overview?.payments_made);
  const advanceTotal = summaryAmount(summary.financial_overview?.advances);

  return (
    <>
      <div className="party-metric-grid">
        {canViewPayments ? (
          <PartyMetric label="Supplier payments" amount={paymentTotal} />
        ) : null}
        {canViewPurchases && canViewPayments ? (
          <>
            <PartyMetric
              label="Outstanding payable"
              amount={summaryAmount(summary.official_outstanding)}
            />
            <PartyMetric
              label="Overdue payable"
              amount={summaryAmount(summary.overdue.amount)}
              detail={`${summary.overdue.count} overdue ${summary.overdue.count === 1 ? "document" : "documents"}`}
            />
          </>
        ) : null}
      </div>
      {canViewPayments ? (
        <section
          className="party-advance-section"
          aria-labelledby="party-advances-title"
        >
          <h3 id="party-advances-title">Advances</h3>
          <div className="party-metric-grid">
            <PartyMetric
              label="Supplier advances available"
              amount={advanceTotal}
            />
          </div>
        </section>
      ) : null}
      {restricted && hasActivity ? (
        <p className="party-detail-note" role="note">
          Some financial statistics are hidden because your role lacks access to
          the related modules.
        </p>
      ) : null}
      {!hasActivity ? (
        <p className="party-detail-note" role="note">
          Financial statistics are unavailable for your permissions.
        </p>
      ) : null}
    </>
  );
}

const GSTIN_FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function PartyListPage({
  permissions,
  companyId,
  partyType,
}: Props & { partyType?: PartyKind }) {
  const navigate = useNavigate();
  const [notice, setNotice] = usePartyNotice();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(
    Number(searchParams.get("per_page") ?? 25),
  );
  const type = partyType ?? searchParams.get("type") ?? "all";
  const status = searchParams.get("status") ?? "active";
  const sortParam = searchParams.get("sort");
  const sortKey: PartySort = isPartySort(sortParam)
    ? sortParam
    : partyType === "vendor"
      ? "oldest"
      : "latest";
  const [states, setStates] = useState<StateOption[]>([]);
  const [rows, setRows] = useState<Party[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const listRequestKey = JSON.stringify([
    companyId,
    debounced,
    page,
    perPage,
    reload,
    status,
    type,
    partyType ? sortKey : "",
  ]);
  const [loadedListKey, setLoadedListKey] = useState("");
  const loading = loadedListKey !== listRequestKey;
  const [copyFeedback, setCopyFeedback] = useState<{
    message: string;
    failed: boolean;
  } | null>(null);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [sortMenuHovered, setSortMenuHovered] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Party | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [createDrawerType, setCreateDrawerType] = useState<PartyKind | null>(
    null,
  );
  const manage = can("party.manage", permissions);
  const closeCreateDrawer = useCallback(() => setCreateDrawerType(null), []);
  const handlePartyCreated = useCallback(
    (party: Party) => {
      setCreateDrawerType(null);
      const label = party.type === "vendor" ? "Vendor" : "Customer";
      setNotice(`${label} created successfully.`);
      setReload((value) => value + 1);
    },
    [setNotice, setReload],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    void getStates()
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void getPartyDataSource()
      .then((source) =>
        source.list(
          companyId,
          {
            q: debounced.length >= 2 ? debounced : undefined,
            type:
              type === "all"
                ? undefined
                : (type as "customer" | "vendor" | "both"),
            is_active: status === "all" ? undefined : status === "active",
            sort: partyType ? sortKey : undefined,
            per_page: perPage,
            page,
          },
          controller.signal,
        ),
      )
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result.data);
          setTotal(result.total);
          setLastPage(result.last_page);
          setError("");
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(partyError(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedListKey(listRequestKey);
      });
    return () => controller.abort();
  }, [
    companyId,
    debounced,
    listRequestKey,
    page,
    perPage,
    partyType,
    reload,
    sortKey,
    status,
    type,
  ]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === "all" && key !== "status") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  const deleteParty = async () => {
    if (!deleteTarget || !partyType) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const source = await getPartyDataSource();
      if (partyType === "customer") {
        await source.deleteCustomer(companyId, deleteTarget.id);
      } else {
        await source.deleteVendor(companyId, deleteTarget.id);
      }
      setDeleteTarget(null);
      setReload((value) => value + 1);
      setNotice(
        `${partyType === "customer" ? "Customer" : "Vendor"} deleted successfully.`,
      );
    } catch (caught) {
      setDeleteError(partyError(caught));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section className="masters-page party-list-page">
      {notice ? (
        <div className="party-success-notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      ) : null}
      <div className="party-list-summary">
        <div>
          <span className="party-list-eyebrow">
            {partyType
              ? partyType === "customer"
                ? "Customers"
                : "Vendors"
              : "Customers and vendors"}
          </span>
          <strong>
            {loading
              ? "Loading records…"
              : `${total} ${partyType ? (total === 1 ? partyType : `${partyType}s`) : total === 1 ? "party" : "parties"}`}
          </strong>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() =>
              partyType
                ? setCreateDrawerType(partyType)
                : navigate("/masters/parties/new")
            }
          >
            <span aria-hidden="true">+</span>
            {partyType
              ? `New ${partyType === "customer" ? "Customer" : "Vendor"}`
              : "New Party"}
          </button>
        ) : null}
      </div>
      <MockModeBanner />
      <div className="panel party-list-toolbar" aria-label="Party filters">
        <label className="search-field">
          <span>Search by display name</span>
          <span className="party-search-control">
            <svg
              className="party-search-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="11" cy="11" r="6" />
              <path d="m16 16 4 4" />
            </svg>
            <input
              className="finance-control"
              aria-label="Search by display name"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search name, GSTIN or legal name"
            />
          </span>
        </label>
        {!partyType ? (
          <fieldset className="segmented-field">
            <legend>Type</legend>
            {[
              ["all", "All"],
              ["customer", "Customer"],
              ["vendor", "Vendor"],
              ["both", "Both"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={type === value ? "is-selected" : ""}
                aria-pressed={type === value}
                onClick={() => setFilter("type", value)}
              >
                {label}
              </button>
            ))}
          </fieldset>
        ) : null}
        <div className="party-toolbar-controls">
          {partyType ? (
            <div
              className="party-sort-menu"
              onMouseEnter={() => setSortMenuHovered(true)}
              onMouseLeave={() => setSortMenuHovered(false)}
            >
              <button
                type="button"
                className="party-sort-button"
                aria-haspopup="menu"
                aria-expanded={sortMenuOpen || sortMenuHovered}
                onClick={() => setSortMenuOpen((open) => !open)}
              >
                <span>
                  Sort By:{" "}
                  <strong>
                    {partySortOptions.find((option) => option.value === sortKey)
                      ?.label ?? "Latest"}
                  </strong>
                </span>
                <svg
                  viewBox="0 0 24 24"
                  width={16}
                  height={16}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {sortMenuOpen || sortMenuHovered ? (
                <div className="party-sort-menu-panel" role="menu">
                  {partySortOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sortKey === option.value}
                      onClick={() => {
                        setPage(1);
                        setFilter("sort", option.value);
                        setSortMenuOpen(false);
                        setSortMenuHovered(false);
                      }}
                    >
                      <span aria-hidden="true">
                        {sortKey === option.value ? "✓" : ""}
                      </span>
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <label>
            <span>Status</span>
            <select
              className="finance-control"
              value={status}
              onChange={(event) => setFilter("status", event.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>
      </div>
      {search.length === 1 ? (
        <p className="field-hint" role="status">
          Enter at least 2 characters to search.
        </p>
      ) : null}
      {search.length >= 2 || status !== "all" || type !== "all" ? (
        <div
          className="chip-row party-filter-chips"
          role="group"
          aria-label="Active filters"
        >
          {search.length >= 2 ? (
            <button type="button" onClick={() => setSearch("")}>
              Search: {search} <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {status !== "all" ? (
            <button type="button" onClick={() => setFilter("status", "all")}>
              Status: {statusLabel(status === "active")}{" "}
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {!partyType && type !== "all" ? (
            <button type="button" onClick={() => setFilter("type", "all")}>
              Type: {typeLabel(type as PartyType)}{" "}
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </div>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {copyFeedback && !copyFeedback.failed ? copyFeedback.message : ""}
      </span>
      {copyFeedback?.failed ? (
        <span className="sr-only" role="alert">
          {copyFeedback.message}
        </span>
      ) : null}
      <div className="panel masters-table-panel">
        {loading ? (
          <div className="empty-state" role="status">
            Loading parties…
          </div>
        ) : null}
        {!loading && error ? (
          <div className="empty-state" role="alert">
            <h2>
              {partyType
                ? `Could not load ${partyType}s`
                : "Could not load customers and vendors"}
            </h2>
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setReload((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : null}
        {!loading && !error && rows.length === 0 ? (
          <div className="empty-state finance-empty-state">
            <h2>No data found</h2>
            <p>
              {partyType
                ? `Add a ${partyType} when you need to keep its tax and contact details.`
                : "Adjust the filters or add a new party."}
            </p>
          </div>
        ) : null}
        {!loading && !error && rows.length > 0 ? (
          <div className="party-table-card">
            <div className="party-table-card-header">
              <div>
                <strong>
                  {partyType
                    ? `${partyType === "customer" ? "Customer" : "Vendor"} records`
                    : "Party records"}
                </strong>
                <span>{total} total</span>
              </div>
            </div>
            <div className="table-scroll finance-table-scroll">
              <table
                className={`masters-table party-masters-table party-records-table finance-table${partyType ? " party-role-records-table" : ""}`}
              >
                <thead>
                  <tr>
                    {partyType ? (
                      <th>
                        {partyType === "customer" ? "Customer ID" : "Vendor ID"}
                      </th>
                    ) : null}
                    <th>Customer Name</th>
                    {!partyType ? <th>Type</th> : null}
                    <th>GSTIN</th>
                    <th>State</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th className="column-status">Status</th>
                    <th className="column-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((party) => (
                    <tr key={party.id}>
                      {partyType ? (
                        <td>
                          <Link
                            className="party-number-link"
                            to={`/masters/parties/${party.id}`}
                            state={
                              partyType ? { partyRole: partyType } : undefined
                            }
                          >
                            <strong className="party-number-cell mono">
                              {partyType === "customer"
                                ? (party.customer_number ?? "—")
                                : (party.vendor_number ?? "—")}
                            </strong>
                          </Link>
                        </td>
                      ) : null}
                      <td>
                        <div className="party-name-cell">
                          <span className="party-name-text">
                            <Link
                              to={`/masters/parties/${party.id}`}
                              state={
                                partyType ? { partyRole: partyType } : undefined
                              }
                            >
                              {party.display_name}
                            </Link>
                            {party.legal_name ? (
                              <span className="party-legal-name">
                                {party.legal_name}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      {!partyType ? <td>{typeLabel(party.type)}</td> : null}
                      <td>
                        {party.gstin ? (
                          <span className="party-gstin-cell">
                            <span className="mono">{party.gstin}</span>
                            {!partyType ? (
                              <button
                                type="button"
                                className="gstin-copy-button"
                                aria-label="Copy GSTIN"
                                onClick={() => {
                                  if (!navigator.clipboard?.writeText) {
                                    setCopyFeedback({
                                      message:
                                        "Could not copy GSTIN. Check clipboard permissions and try again.",
                                      failed: true,
                                    });
                                    return;
                                  }
                                  void navigator.clipboard
                                    .writeText(party.gstin ?? "")
                                    .then(() =>
                                      setCopyFeedback({
                                        message: "GSTIN copied.",
                                        failed: false,
                                      }),
                                    )
                                    .catch(() =>
                                      setCopyFeedback({
                                        message:
                                          "Could not copy GSTIN. Check clipboard permissions and try again.",
                                        failed: true,
                                      }),
                                    );
                                }}
                              >
                                Copy
                              </button>
                            ) : null}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {states.find((state) => state.code === party.state_code)
                          ?.name ?? "—"}
                      </td>
                      <td>{party.email ?? "—"}</td>
                      <td className="mono">{party.phone ?? "—"}</td>
                      <td className="column-status">
                        <span
                          className={`master-status finance-status ${party.is_active ? "is-active" : "is-archived"}`}
                        >
                          <span aria-hidden="true">
                            {party.is_active ? "✓" : "—"}
                          </span>
                          {statusLabel(party.is_active)}
                        </span>
                      </td>
                      <td className="column-actions">
                        <div className="party-row-actions finance-row-actions">
                          <Link
                            className="secondary-button party-row-action party-row-view finance-action-button finance-action-view"
                            to={`/masters/parties/${party.id}`}
                            state={
                              partyType ? { partyRole: partyType } : undefined
                            }
                            aria-label={`View ${party.display_name}`}
                            title="View"
                          >
                            <PartyActionIcon name="view" />
                          </Link>
                          {manage ? (
                            <Link
                              className="party-row-edit party-row-action finance-action-button finance-action-edit"
                              to={`/masters/parties/${party.id}/edit`}
                              state={
                                partyType ? { partyRole: partyType } : undefined
                              }
                              aria-label={`Edit ${party.display_name}`}
                              title="Edit"
                            >
                              <PartyActionIcon name="edit" />
                            </Link>
                          ) : null}
                          {manage && partyType ? (
                            <button
                              type="button"
                              className="party-row-delete party-row-action finance-action-button finance-action-delete"
                              aria-label={`Delete ${party.display_name}`}
                              title="Delete"
                              onClick={() => {
                                setDeleteError("");
                                setDeleteTarget(party);
                              }}
                            >
                              <PartyActionIcon name="delete" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        {!loading && !error ? (
          <FinancePagination
            page={page}
            pageSize={perPage}
            pageSizes={[25, 50, 100]}
            itemCount={rows.length}
            itemLabel={
              partyType === "customer"
                ? "customers"
                : partyType === "vendor"
                  ? "vendors"
                  : "parties"
            }
            itemLabelSingular={partyType ?? "party"}
            canPrevious={page > 1}
            canNext={page < lastPage}
            onPageSizeChange={(size) => {
              setPerPage(size);
              setPage(1);
              setFilter("per_page", String(size));
            }}
            onPrevious={() => setPage((value) => Math.max(1, value - 1))}
            onNext={() => setPage((value) => Math.min(lastPage, value + 1))}
          />
        ) : null}
      </div>
      {createDrawerType ? (
        <PartyCreateDrawer
          companyId={companyId}
          permissions={permissions}
          defaultType={createDrawerType}
          description={`Add ${createDrawerType} details without leaving this page.`}
          onClose={closeCreateDrawer}
          onCreated={handlePartyCreated}
        />
      ) : null}
      {deleteTarget && partyType ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="party-delete-title"
          >
            <h2 id="party-delete-title">
              Delete {partyType === "customer" ? "customer" : "vendor"}?
            </h2>
            <p>
              {deleteTarget.type === "both"
                ? `This removes the ${partyType} role from this record.`
                : `This moves the ${partyType} out of the active list.`}
            </p>
            {deleteError ? (
              <p className="party-detail-note is-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="system-dialog-actions">
              <button
                type="button"
                className="cancel-button"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={deleteBusy}
                onClick={() => void deleteParty()}
              >
                {deleteBusy
                  ? "Deleting…"
                  : `Delete ${partyType === "customer" ? "customer" : "vendor"}`}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

export function PartyFormPage({
  permissions,
  companyId,
  defaultType,
  embedded = false,
  onCancel,
  onCreated,
}: Props & {
  defaultType?: PartyKind;
  embedded?: boolean;
  onCancel?: () => void;
  onCreated?: (party: Party) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const manage = can("party.manage", permissions);
  const requestedPartyRole = partyRoleFromLocation(location.state);
  const [states, setStates] = useState<StateOption[]>([]);
  const [type, setType] = useState<PartyType>(defaultType ?? "customer");
  const [displayName, setDisplayName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [securityAdvanceEnabled, setSecurityAdvanceEnabled] = useState(false);
  const [securityAdvanceDescription, setSecurityAdvanceDescription] =
    useState("");
  const [securityAdvanceAmount, setSecurityAdvanceAmount] = useState("");
  const [securityAdvanceFromDate, setSecurityAdvanceFromDate] = useState("");
  const [securityAdvanceTillDate, setSecurityAdvanceTillDate] = useState("");
  const [gstin, setGstin] = useState("");
  const [fetchingGstDetails, setFetchingGstDetails] = useState(false);
  const [gstFetchError, setGstFetchError] = useState("");
  const [gstFetchStatus, setGstFetchStatus] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [billing, setBilling] = useState("");
  const [billingLine2, setBillingLine2] = useState("");
  const [billingCity, setBillingCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [shipping, setShipping] = useState("");
  const [shippingLine2, setShippingLine2] = useState("");
  const [shippingCity, setShippingCity] = useState("");
  const [shippingPostalCode, setShippingPostalCode] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(false);
  const [similar, setSimilar] = useState<Party[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [loadAttempt, setLoadAttempt] = useState(0);
  const editRequestKey = JSON.stringify([
    companyId,
    id ?? null,
    loadAttempt,
    requestedPartyRole ?? null,
  ]);
  const [loadedPartyKey, setLoadedPartyKey] = useState("");
  const [loadFailure, setLoadFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const loadingParty = Boolean(id) && loadedPartyKey !== editRequestKey;
  const loadError =
    loadFailure?.key === editRequestKey ? loadFailure.message : "";
  const gstLookupController = useRef<AbortController | null>(null);
  const fetchedGstin = useRef("");
  const billingAddressRef = useRef<PartyAddress | null>(null);
  const shippingAddressRef = useRef<PartyAddress | null>(null);
  const manuallyEditedGstFields = useRef(
    new Set<keyof GstRegistrationDetails>(),
  );
  const recordType = defaultType ?? (id || type === "both" ? "party" : type);
  const recordTypeLabel =
    recordType === "party"
      ? "Party"
      : recordType[0].toUpperCase() + recordType.slice(1);
  const isCustomerCreate = !id && defaultType === "customer";

  useEffect(
    () => () => {
      gstLookupController.current?.abort();
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void getStates()
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    if (id) {
      void getPartyDataSource()
        .then((source) =>
          source.get(companyId, id, undefined, requestedPartyRole),
        )
        .then((party) => {
          if (!active) return;
          setType(party.type);
          setDisplayName(party.display_name);
          setLegalName(party.legal_name ?? "");
          setEmail(party.email ?? "");
          setPhone(party.phone ?? "");
          setGstin(party.gstin ?? "");
          setStateCode(party.state_code ?? "");
          const billingAddress = party.addresses.find(
            (address) => address.type === "billing",
          );
          const shippingAddress = party.addresses.find(
            (address) => address.type === "shipping",
          );
          billingAddressRef.current = billingAddress ?? null;
          shippingAddressRef.current = shippingAddress ?? null;
          setBilling(billingAddress?.address_line1 ?? "");
          setBillingLine2(billingAddress?.address_line2 ?? "");
          setBillingCity(billingAddress?.city ?? "");
          setPostalCode(billingAddress?.postal_code ?? "");
          setShipping(shippingAddress?.address_line1 ?? "");
          setShippingLine2(shippingAddress?.address_line2 ?? "");
          setShippingCity(shippingAddress?.city ?? "");
          setShippingPostalCode(shippingAddress?.postal_code ?? "");
        })
        .catch((caught) => {
          if (active)
            setLoadFailure({
              key: editRequestKey,
              message: partyError(caught),
            });
        })
        .finally(() => {
          if (active) setLoadedPartyKey(editRequestKey);
        });
    }
    return () => {
      active = false;
    };
  }, [companyId, editRequestKey, id, requestedPartyRole]);

  useEffect(() => {
    if (displayName.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getPartyDataSource()
        .then((source) =>
          source.list(
            companyId,
            { q: displayName, per_page: 5, page: 1 },
            controller.signal,
          ),
        )
        .then((result) => {
          if (!controller.signal.aborted) setSimilar(result.data);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [companyId, displayName]);

  const fetchGstRegistration = async (manual = false) => {
    const normalizedGstin = gstin.trim().toUpperCase();
    if (id || !GSTIN_FORMAT.test(normalizedGstin)) return;
    if (
      gstLookupController.current ||
      (!manual && fetchedGstin.current === normalizedGstin)
    ) {
      return;
    }

    const controller = new AbortController();
    gstLookupController.current = controller;
    setFetchingGstDetails(true);
    setGstFetchError("");
    setGstFetchStatus("");
    try {
      const details = await getGstDetails(normalizedGstin, controller.signal);
      if (controller.signal.aborted) return;

      setGstin(normalizedGstin);
      const gstStateCode = normalizedGstin.slice(0, 2);
      setStateCode(
        states.some((state) => state.code === gstStateCode) ? gstStateCode : "",
      );
      const fetchedField = (
        current: string,
        field: keyof GstRegistrationDetails,
        fetched: string | undefined,
      ) =>
        current.trim() && manuallyEditedGstFields.current.has(field)
          ? current
          : (fetched ?? "");
      setLegalName((value) =>
        fetchedField(value, "legalName", details.legalName),
      );
      setDisplayName((value) =>
        fetchedField(
          value,
          "tradeName",
          details.tradeName ?? details.legalName,
        ),
      );
      setBilling((value) =>
        fetchedField(value, "addressLine1", details.addressLine1),
      );
      setBillingCity((value) => fetchedField(value, "city", details.city));
      setPostalCode((value) =>
        fetchedField(value, "postalCode", details.postalCode),
      );
      fetchedGstin.current = normalizedGstin;
      setGstFetchStatus(
        "GST details fetched. Review the filled fields before saving.",
      );
    } catch (caught) {
      if (!controller.signal.aborted) setGstFetchError(partyError(caught));
    } finally {
      if (gstLookupController.current === controller) {
        gstLookupController.current = null;
        setFetchingGstDetails(false);
      }
    }
  };

  if (!manage)
    return (
      <>
        <MockModeBanner />
        <div className="notice-box" role="alert">
          This page is read-only because you do not have party.manage.
        </div>
      </>
    );

  if (id && loadingParty) {
    return (
      <section className="masters-page party-form-page">
        <MockModeBanner />
        <div className="empty-state" role="status">
          Loading {recordTypeLabel.toLowerCase()} details…
        </div>
      </section>
    );
  }

  if (id && loadError) {
    return (
      <section className="masters-page party-form-page">
        <MockModeBanner />
        <div className="empty-state" role="alert">
          <h2>{recordTypeLabel} details could not be loaded</h2>
          <p>{loadError}</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    const securityAdvance =
      isCustomerCreate && securityAdvanceEnabled
        ? {
            description: securityAdvanceDescription,
            amount: securityAdvanceAmount,
            from_date: securityAdvanceFromDate,
            till_date: securityAdvanceTillDate,
          }
        : null;
    if (securityAdvance) {
      const validationErrors = validateSecurityAdvance(securityAdvance);
      if (Object.keys(validationErrors).length > 0) {
        const errors: Record<string, string[]> = {};
        for (const [field, message] of Object.entries(validationErrors)) {
          if (message) errors[`security_advance.${field}`] = [message];
        }
        setFieldErrors(errors);
        return;
      }
    }
    setBusy(true);
    try {
      const source = await getPartyDataSource();
      const input = {
        type: id ? type : (defaultType ?? type),
        display_name: displayName,
        legal_name: legalName || null,
        gstin: gstin || null,
        email: email || null,
        phone: phone || null,
        state_code: stateCode || null,
        billing_address: billing
          ? {
              ...(billingAddressRef.current ?? {}),
              type: "billing",
              address_line1: billing,
              address_line2: billingLine2 || null,
              city: billingCity,
              state_code: stateCode || null,
              postal_code: postalCode || null,
              country: "IN",
            }
          : null,
        shipping_address: sameAsBilling
          ? null
          : shipping
            ? {
                ...(shippingAddressRef.current ?? {}),
                type: "shipping",
                address_line1: shipping,
                address_line2: shippingLine2 || null,
                city: shippingCity,
                state_code: stateCode || null,
                postal_code: shippingPostalCode || null,
                country: "IN",
              }
            : null,
        ...(securityAdvance ? { security_advance: securityAdvance } : {}),
      };
      if (id) await source.update(companyId, id, input);
      else {
        const createdParty = await source.create(companyId, input);
        if (onCreated) {
          onCreated(createdParty);
          return;
        }
      }
      const noticeType = defaultType
        ? defaultType[0].toUpperCase() + defaultType.slice(1)
        : typeLabel(type);
      const noticeVerb = id ? "updated" : "created";
      navigate(
        id
          ? `/masters/parties/${id}`
          : defaultType
            ? `/masters/${defaultType}s`
            : "/masters/parties",
        {
          state: {
            partyNotice: `${noticeType} ${noticeVerb} successfully.`,
            ...(id && type !== "both" ? { partyRole: type } : {}),
          },
        },
      );
    } catch (caught) {
      setError(partyError(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.errors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className={`masters-page party-form-page${embedded ? " is-embedded" : ""}${!id && defaultType ? " is-create-form" : ""}`}
    >
      <MockModeBanner />
      {error || Object.keys(fieldErrors).length > 0 ? (
        <div className="error-box finance-form-error" role="alert">
          {error ? <p>{error}</p> : null}
          {Object.keys(fieldErrors).length > 0 ? (
            <>
              <strong>Review the fields</strong>
              <ul>
                {Object.entries(fieldErrors).map(([field, messages]) =>
                  messages.map((message) => (
                    <li key={`${field}-${message}`}>
                      {field}: {message}
                    </li>
                  )),
                )}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      <form
        className="panel master-form party-form finance-form"
        onSubmit={submit}
      >
        <div className="party-form-intro">
          <div>
            <span className="party-form-kicker">
              {id
                ? `Edit ${type === "both" ? "Party" : type === "customer" ? "Customer" : "Vendor"}`
                : defaultType
                  ? `New ${defaultType === "customer" ? "Customer" : "Vendor"}`
                  : "New Party"}
            </span>
            <h2>
              {id
                ? displayName || "Party Details"
                : defaultType === "vendor"
                  ? "Vendor Information"
                  : "Customer Information"}
            </h2>
          </div>
          <span className="party-required-note">
            <strong className="required-mark" aria-hidden="true">
              *
            </strong>{" "}
            Required Fields
          </span>
        </div>
        <section
          className="party-form-section"
          aria-labelledby="party-tax-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              01
            </span>
            <div>
              <h2 id="party-tax-heading">Tax Registration</h2>
              <p>GSTIN and the state linked to this registration.</p>
            </div>
          </header>
          <div className="form-grid party-fields-grid party-tax-grid">
            <div className="gstin-field">
              <label htmlFor="party-gstin">
                <span>GSTIN</span>
              </label>
              <input
                id="party-gstin"
                className="mono"
                value={gstin}
                onChange={(event) => {
                  const value = event.target.value.toUpperCase();
                  gstLookupController.current?.abort();
                  gstLookupController.current = null;
                  fetchedGstin.current = "";
                  setFetchingGstDetails(false);
                  setGstFetchError("");
                  setGstFetchStatus("");
                  setGstin(value);
                  const statePrefix = value.match(/^\d{2}/)?.[0];
                  setStateCode(
                    statePrefix &&
                      states.some((state) => state.code === statePrefix)
                      ? statePrefix
                      : "",
                  );
                }}
                onBlur={() => {
                  if (!id) void fetchGstRegistration();
                }}
              />
              {!id ? (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    busy ||
                    fetchingGstDetails ||
                    !GSTIN_FORMAT.test(gstin.trim().toUpperCase())
                  }
                  onClick={() => void fetchGstRegistration(true)}
                >
                  {fetchingGstDetails
                    ? "Fetching GST details…"
                    : "Fetch GST Details"}
                </button>
              ) : null}
            </div>
            <label>
              <span>State</span>
              <select
                value={stateCode}
                onChange={(event) => setStateCode(event.target.value)}
              >
                <option value="">Select state</option>
                {states.map((state) => (
                  <option key={state.code} value={state.code}>
                    {state.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {fetchingGstDetails ? (
            <p className="field-hint party-gst-feedback" role="status">
              Fetching GST registration details…
            </p>
          ) : null}
          {gstFetchStatus ? (
            <p className="field-hint party-gst-feedback" role="status">
              {gstFetchStatus}
            </p>
          ) : null}
          {gstFetchError ? (
            <div
              className="error-box party-gst-error finance-form-error"
              role="alert"
            >
              <p>{gstFetchError}</p>
              <button
                type="button"
                className="secondary-button"
                disabled={fetchingGstDetails}
                onClick={() => void fetchGstRegistration(true)}
              >
                Retry GST Lookup
              </button>
            </div>
          ) : null}
          <p className="field-hint party-tax-note">
            Format and state-prefix hints only. This does not confirm GSTN
            registration or checksum validity.
          </p>
        </section>
        <section
          className="party-form-section"
          aria-labelledby="party-profile-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              02
            </span>
            <div>
              <h2 id="party-profile-heading">Basic Details</h2>
              <p>Who they are and how to reach them.</p>
            </div>
          </header>
          <div className="form-grid party-fields-grid party-details-grid">
            {!defaultType || id ? (
              <label>
                <span>Type</span>
                <select
                  value={type}
                  onChange={(event) => setType(event.target.value as PartyType)}
                >
                  <option value="customer">Customer</option>
                  <option value="vendor">Vendor</option>
                  <option value="both">Customer and Vendor</option>
                </select>
              </label>
            ) : null}
            <label>
              <span>
                Display name{" "}
                <strong className="required-mark" aria-hidden="true">
                  *
                </strong>
              </span>
              <input
                required
                value={displayName}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("tradeName");
                  setDisplayName(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Legal name</span>
              <input
                value={legalName}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("legalName");
                  setLegalName(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              <span>Phone</span>
              <input
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </label>
          </div>
        </section>
        {similar.length > 0 ? (
          <aside className="similar-panel">
            <strong>Similar existing records</strong>
            <p>This is a hint, not a duplicate check.</p>
            <ul>
              {similar.map((party) => (
                <li key={party.id}>
                  <Link to={`/masters/parties/${party.id}`}>
                    {party.display_name}
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}
        <section
          className="party-form-section"
          aria-labelledby="party-address-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              03
            </span>
            <div>
              <h2 id="party-address-heading">Addresses</h2>
              <p>Billing and shipping details.</p>
            </div>
          </header>
          <div className="party-address-columns">
            <div className="party-address-block">
              <div className="party-address-block-head">
                <h3>Billing Address</h3>
              </div>
              <div className="party-address-fields">
                <label className="is-wide">
                  <span>Address line 1</span>
                  <input
                    value={billing}
                    onChange={(event) => {
                      manuallyEditedGstFields.current.add("addressLine1");
                      setBilling(event.target.value);
                    }}
                  />
                </label>
                <label className="is-wide">
                  <span>Address line 2</span>
                  <input
                    value={billingLine2}
                    onChange={(event) => setBillingLine2(event.target.value)}
                  />
                </label>
                <label>
                  <span>City</span>
                  <input
                    value={billingCity}
                    onChange={(event) => {
                      manuallyEditedGstFields.current.add("city");
                      setBillingCity(event.target.value);
                    }}
                  />
                </label>
                <label>
                  <span>Postal code</span>
                  <input
                    className="mono"
                    value={postalCode}
                    onChange={(event) => {
                      manuallyEditedGstFields.current.add("postalCode");
                      setPostalCode(event.target.value);
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="party-address-block">
              <div className="party-address-block-head">
                <h3>Shipping Address</h3>
                <label className="party-same-toggle">
                  <input
                    type="checkbox"
                    checked={sameAsBilling}
                    onChange={(event) => {
                      setSameAsBilling(event.target.checked);
                      if (event.target.checked) setShipping(billing);
                    }}
                  />
                  <span>Same as billing</span>
                </label>
              </div>
              <div className="party-address-fields">
                <label className="is-wide">
                  <span>Address line 1</span>
                  <input
                    value={sameAsBilling ? billing : shipping}
                    disabled={sameAsBilling}
                    onChange={(event) => setShipping(event.target.value)}
                  />
                </label>
                <label className="is-wide">
                  <span>Address line 2</span>
                  <input
                    value={sameAsBilling ? billingLine2 : shippingLine2}
                    disabled={sameAsBilling}
                    onChange={(event) => setShippingLine2(event.target.value)}
                  />
                </label>
                <label>
                  <span>City</span>
                  <input
                    value={sameAsBilling ? billingCity : shippingCity}
                    disabled={sameAsBilling}
                    onChange={(event) => setShippingCity(event.target.value)}
                  />
                </label>
                <label>
                  <span>Postal code</span>
                  <input
                    className="mono"
                    value={sameAsBilling ? postalCode : shippingPostalCode}
                    disabled={sameAsBilling}
                    onChange={(event) =>
                      setShippingPostalCode(event.target.value)
                    }
                  />
                </label>
              </div>
            </div>
          </div>
        </section>
        {isCustomerCreate ? (
          <>
            <label className="party-security-advance-toggle">
              <input
                type="checkbox"
                checked={securityAdvanceEnabled}
                onChange={(event) =>
                  setSecurityAdvanceEnabled(event.currentTarget.checked)
                }
              />
              <span className="party-security-advance-toggle-copy">
                <strong>Security Advance</strong>
                <small>Add a security advance for this customer.</small>
              </span>
              <span className="party-security-advance-badge">Optional</span>
            </label>
            {securityAdvanceEnabled ? (
              <section
                className="party-form-section party-security-advance-section"
                aria-labelledby="party-security-advance-heading"
              >
                <header className="party-section-heading">
                  <span className="party-section-number" aria-hidden="true">
                    04
                  </span>
                  <div>
                    <h2 id="party-security-advance-heading">
                      Security Advance
                    </h2>
                    <p>Enter the advance description, amount, and term.</p>
                  </div>
                </header>
                <div className="form-grid party-fields-grid party-security-advance-fields">
                  <label className="is-wide">
                    <span>Description</span>
                    <input
                      value={securityAdvanceDescription}
                      onChange={(event) =>
                        setSecurityAdvanceDescription(event.currentTarget.value)
                      }
                    />
                  </label>
                  <label>
                    <span>Amount</span>
                    <input
                      inputMode="decimal"
                      value={securityAdvanceAmount}
                      onChange={(event) =>
                        setSecurityAdvanceAmount(event.currentTarget.value)
                      }
                    />
                  </label>
                  <label>
                    <span>From Date</span>
                    <input
                      type="date"
                      value={securityAdvanceFromDate}
                      onChange={(event) =>
                        setSecurityAdvanceFromDate(event.currentTarget.value)
                      }
                    />
                  </label>
                  <label>
                    <span>Till Date</span>
                    <input
                      type="date"
                      value={securityAdvanceTillDate}
                      onChange={(event) =>
                        setSecurityAdvanceTillDate(event.currentTarget.value)
                      }
                    />
                  </label>
                </div>
              </section>
            ) : null}
          </>
        ) : null}
        <div className="form-actions party-form-actions">
          <button
            type="button"
            className="cancel-button"
            onClick={() => (onCancel ? onCancel() : navigate(-1))}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || fetchingGstDetails}
          >
            {busy
              ? "Saving…"
              : !id && defaultType
                ? "Save"
                : `Save ${id ? (type === "both" ? "Party" : type === "customer" ? "Customer" : "Vendor") : "Party"}`}
          </button>
        </div>
      </form>
    </section>
  );
}

function emptyCustomerSecurityAdvance(): SecurityAdvanceInput {
  return { description: "", amount: "", from_date: "", till_date: "" };
}

function CustomerSecurityAdvanceCard({
  canManage,
  securityAdvance,
  busy,
  error,
  fieldErrors,
  onSave,
}: {
  canManage: boolean;
  securityAdvance: Party["security_advance"];
  busy: boolean;
  error: string;
  fieldErrors: Record<string, string[]>;
  onSave: (input: SecurityAdvanceInput | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(emptyCustomerSecurityAdvance);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationErrors, setValidationErrors] =
    useState<SecurityAdvanceValidationErrors>({});

  useEffect(() => {
    if (!confirmDelete) return;
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmDelete(false);
    };
    document.addEventListener("keydown", dismissOnEscape);
    return () => document.removeEventListener("keydown", dismissOnEscape);
  }, [confirmDelete]);

  const startAdd = () => {
    setDraft(emptyCustomerSecurityAdvance());
    setValidationErrors({});
    setEditing(true);
  };
  const startEdit = () => {
    if (!securityAdvance) return;
    setDraft({
      description: securityAdvance.description,
      amount: securityAdvance.amount,
      from_date: securityAdvance.from_date,
      till_date: securityAdvance.till_date,
    });
    setValidationErrors({});
    setEditing(true);
  };
  const cancelEdit = () => {
    setDraft(
      securityAdvance
        ? {
            description: securityAdvance.description,
            amount: securityAdvance.amount,
            from_date: securityAdvance.from_date,
            till_date: securityAdvance.till_date,
          }
        : emptyCustomerSecurityAdvance(),
    );
    setValidationErrors({});
    setEditing(false);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateSecurityAdvance(draft);
    setValidationErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if (await onSave(draft)) setEditing(false);
  };
  const fieldError = (field: keyof SecurityAdvanceInput) =>
    validationErrors[field] ??
    fieldErrors[`security_advance.${field}`]?.join(" ") ??
    fieldErrors[field]?.join(" ");

  return (
    <section
      className="panel party-detail-section party-security-advance-card"
      aria-labelledby="party-security-advance-card-title"
    >
      <div className="party-detail-section-heading party-security-advance-heading">
        <div>
          <h2 id="party-security-advance-card-title">Security Advance</h2>
        </div>
        {canManage && !editing && securityAdvance ? (
          <div className="party-security-advance-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={startEdit}
            >
              Edit Security Advance
            </button>
            <button
              type="button"
              className="danger-button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete Security Advance
            </button>
          </div>
        ) : null}
      </div>
      {error && !confirmDelete ? (
        <div className="error-box" role="alert">
          <p>{error}</p>
        </div>
      ) : null}
      {!confirmDelete && Object.keys(fieldErrors).length > 0 ? (
        <div className="error-box" role="alert">
          <strong>Review the Security Advance fields</strong>
          <ul>
            {Object.entries(fieldErrors).flatMap(([field, messages]) =>
              messages.map((message) => (
                <li key={`${field}-${message}`}>
                  {field}: {message}
                </li>
              )),
            )}
          </ul>
        </div>
      ) : null}
      {securityAdvance ? (
        <dl className="party-security-advance-details">
          <div>
            <dt>Description</dt>
            <dd>{securityAdvance.description || "—"}</dd>
          </div>
          <div>
            <dt>Amount</dt>
            <dd>{securityAdvance.amount || "—"}</dd>
          </div>
          <div>
            <dt>From Date</dt>
            <dd>{securityAdvance.from_date || "—"}</dd>
          </div>
          <div>
            <dt>Till Date</dt>
            <dd>{securityAdvance.till_date || "—"}</dd>
          </div>
        </dl>
      ) : !editing ? (
        <div className="party-security-advance-empty">
          <p className="party-detail-note">
            No Security Advance is recorded for this customer.
          </p>
          {canManage ? (
            <button type="button" className="primary-button" onClick={startAdd}>
              Add Security Advance
            </button>
          ) : null}
        </div>
      ) : null}
      {editing ? (
        <form
          className="party-security-advance-form"
          onSubmit={save}
          aria-label="Security Advance details"
        >
          <div className="party-security-advance-edit-fields">
            <label className="is-wide">
              <span>Description</span>
              <input
                value={draft.description}
                aria-invalid={Boolean(fieldError("description"))}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    description: value,
                  }));
                }}
              />
              {fieldError("description") ? (
                <small
                  className="party-security-advance-field-error"
                  role="alert"
                >
                  {fieldError("description")}
                </small>
              ) : null}
            </label>
            <label>
              <span>Amount</span>
              <input
                inputMode="decimal"
                value={draft.amount}
                aria-invalid={Boolean(fieldError("amount"))}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    amount: value,
                  }));
                  setValidationErrors((current) => ({
                    ...current,
                    amount: undefined,
                  }));
                }}
              />
              {fieldError("amount") ? (
                <small
                  className="party-security-advance-field-error"
                  role="alert"
                >
                  {fieldError("amount")}
                </small>
              ) : null}
            </label>
            <label>
              <span>From Date</span>
              <input
                type="date"
                value={draft.from_date}
                aria-invalid={Boolean(fieldError("from_date"))}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    from_date: value,
                  }));
                  setValidationErrors((current) => ({
                    ...current,
                    from_date: undefined,
                  }));
                }}
              />
              {fieldError("from_date") ? (
                <small
                  className="party-security-advance-field-error"
                  role="alert"
                >
                  {fieldError("from_date")}
                </small>
              ) : null}
            </label>
            <label>
              <span>Till Date</span>
              <input
                type="date"
                value={draft.till_date}
                aria-invalid={Boolean(fieldError("till_date"))}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    till_date: value,
                  }));
                  setValidationErrors((current) => ({
                    ...current,
                    till_date: undefined,
                  }));
                }}
              />
              {fieldError("till_date") ? (
                <small
                  className="party-security-advance-field-error"
                  role="alert"
                >
                  {fieldError("till_date")}
                </small>
              ) : null}
            </label>
          </div>
          <div className="party-security-advance-actions">
            <button
              type="button"
              className="cancel-button"
              disabled={busy}
              onClick={cancelEdit}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Saving…" : "Save Security Advance"}
            </button>
          </div>
        </form>
      ) : null}
      {confirmDelete ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="security-advance-delete-title"
          >
            <h2 id="security-advance-delete-title">
              Delete this Security Advance?
            </h2>
            <p>This removes the Security Advance from the customer record.</p>
            {error ? (
              <p className="party-detail-note is-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="system-dialog-actions">
              <button
                type="button"
                className="cancel-button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={busy}
                onClick={() =>
                  void onSave(null).then((saved) => {
                    if (saved) setConfirmDelete(false);
                  })
                }
              >
                {busy ? "Deleting…" : "Delete Security Advance"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

export function PartyDetailPage({ permissions, companyId }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice, setNotice] = usePartyNotice();
  const [party, setParty] = useState<Party | null>(null);
  const [states, setStates] = useState<StateOption[]>([]);
  const [error, setError] = useState("");
  const [stateError, setStateError] = useState("");
  const [activity, setActivity] = useState<PartyActivity | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState("");
  const [loadedProfilePayments, setLoadedProfilePayments] =
    useState<PartyPaymentHistoryState | null>(null);
  const [loadedProfileJournals, setLoadedProfileJournals] =
    useState<PartyJournalHistoryState | null>(null);
  const activityRefreshController = useRef<AbortController | null>(null);
  const pendingSummaryRefreshController = useRef<AbortController | null>(null);
  const [pendingSummary, setPendingSummary] = useState<PendingSummary | null>(
    null,
  );
  const [pendingSummaryLoading, setPendingSummaryLoading] = useState(true);
  const [pendingSummaryError, setPendingSummaryError] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [securityAdvanceBusy, setSecurityAdvanceBusy] = useState(false);
  const [securityAdvanceError, setSecurityAdvanceError] = useState("");
  const [securityAdvanceFieldErrors, setSecurityAdvanceFieldErrors] = useState<
    Record<string, string[]>
  >({});
  const [deleteConfirmRole, setDeleteConfirmRole] = useState<PartyKind | null>(
    null,
  );
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const routePartyRole = partyRoleFromLocation(location.state) ?? null;
  const permissionsKey = permissions.join("\u0000");
  const requestKey = JSON.stringify([
    companyId,
    id ?? null,
    permissionsKey,
    routePartyRole,
  ]);
  const loading = Boolean(id) && loadedKey !== requestKey;
  const profilePartyId = party?.id;
  const profilePartyType = party?.type;
  const profileHistoryKey = JSON.stringify([
    companyId,
    profilePartyId ?? null,
    profilePartyType ?? null,
    permissionsKey,
  ]);
  const profilePaymentDirections: PartyPaymentDirection[] = [
    ...(profilePartyType === "customer" || profilePartyType === "both"
      ? (["receipt"] as const)
      : []),
    ...(profilePartyType === "vendor" || profilePartyType === "both"
      ? (["payment"] as const)
      : []),
  ];
  const profilePaymentHistory =
    loadedProfilePayments?.key === profileHistoryKey
      ? loadedProfilePayments
      : {
          key: profileHistoryKey,
          records: {},
          loading: {
            receipt:
              can("payment.view", permissions) &&
              profilePaymentDirections.includes("receipt"),
            payment:
              can("payment.view", permissions) &&
              profilePaymentDirections.includes("payment"),
          },
          errors: {},
        };
  const profileJournalHistory =
    loadedProfileJournals?.key === profileHistoryKey
      ? loadedProfileJournals
      : {
          key: profileHistoryKey,
          records: null,
          loading:
            Boolean(profilePartyType) && can("accounting.view", permissions),
          error: "",
        };
  const refreshPartyActivity = useCallback(async () => {
    if (!party) return;
    activityRefreshController.current?.abort();
    const controller = new AbortController();
    activityRefreshController.current = controller;
    setActivityLoading(true);
    setActivityError("");
    try {
      const result = await loadPartyActivity(
        companyId,
        party,
        permissions,
        controller.signal,
      );
      if (!controller.signal.aborted) setActivity(result);
    } catch (caught) {
      if (!controller.signal.aborted) setActivityError(partyError(caught));
    } finally {
      if (!controller.signal.aborted) setActivityLoading(false);
    }
  }, [companyId, party, permissions]);
  const refreshPendingSummary = useCallback(async () => {
    if (!party) return;
    pendingSummaryRefreshController.current?.abort();
    const controller = new AbortController();
    pendingSummaryRefreshController.current = controller;
    setPendingSummaryLoading(true);
    setPendingSummaryError("");
    try {
      const source = getPartyDocumentsDataSource(companyId);
      const result = await source.summary(party.id, controller.signal);
      if (!controller.signal.aborted) setPendingSummary(result);
    } catch (caught) {
      if (!controller.signal.aborted) {
        setPendingSummaryError(partyError(caught));
      }
    } finally {
      if (!controller.signal.aborted) setPendingSummaryLoading(false);
    }
  }, [companyId, party]);
  const refreshPartyAccounting = useCallback(async () => {
    if (party?.type === "vendor") {
      await refreshPendingSummary();
      return;
    }
    await Promise.all([refreshPendingSummary(), refreshPartyActivity()]);
  }, [party, refreshPartyActivity, refreshPendingSummary]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    void getStates()
      .then((values) => {
        if (active) {
          setStates(values);
          setStateError("");
        }
      })
      .catch(() => {
        if (active)
          setStateError("State names are unavailable; showing state codes.");
      });

    if (!id) {
      return () => {
        active = false;
        controller.abort();
      };
    }

    void getPartyDataSource()
      .then((source) =>
        source.get(
          companyId,
          id,
          controller.signal,
          routePartyRole ?? undefined,
        ),
      )
      .then((value) => {
        if (!active) return;
        if (value.id !== id) {
          throw new Error(
            "The server returned a different party than requested.",
          );
        }
        setParty(value);
        setError("");
        setActivity(null);
        setActivityLoading(value.type !== "vendor");
        setActivityError("");
        setPendingSummary(null);
        setPendingSummaryLoading(true);
        setPendingSummaryError("");
        setLoadedKey(requestKey);
        if (value.type !== "vendor") {
          void loadPartyActivity(
            companyId,
            value,
            permissions,
            controller.signal,
          )
            .then((result) => {
              if (active) setActivity(result);
            })
            .catch((caught) => {
              if (active) setActivityError(partyError(caught));
            })
            .finally(() => {
              if (active) setActivityLoading(false);
            });
        }
        pendingSummaryRefreshController.current?.abort();
        const summaryController = new AbortController();
        pendingSummaryRefreshController.current = summaryController;
        void getPartyDocumentsDataSource(companyId)
          .summary(value.id, summaryController.signal)
          .then((result) => {
            if (active && !summaryController.signal.aborted) {
              setPendingSummary(result);
            }
          })
          .catch((caught) => {
            if (active && !summaryController.signal.aborted) {
              setPendingSummaryError(partyError(caught));
            }
          })
          .finally(() => {
            if (active && !summaryController.signal.aborted) {
              setPendingSummaryLoading(false);
            }
          });
      })
      .catch((caught) => {
        if (!active) return;
        if (
          (caught instanceof ApiError && caught.status === 404) ||
          (caught instanceof Error && caught.message === "404")
        ) {
          setParty(null);
          setError("");
        } else {
          setError(partyError(caught));
        }
        setActivity(null);
        setActivityError("");
        setLoadedKey(requestKey);
        setActivityLoading(false);
        setPendingSummary(null);
        setPendingSummaryLoading(false);
        setPendingSummaryError("");
      });

    return () => {
      active = false;
      controller.abort();
      activityRefreshController.current?.abort();
      pendingSummaryRefreshController.current?.abort();
    };
  }, [companyId, id, permissions, requestKey, routePartyRole]);

  useEffect(() => {
    if (!profilePartyId || !profilePartyType) return;
    const controller = new AbortController();
    const roles =
      profilePartyType === "both"
        ? (["customer", "vendor"] as const)
        : ([profilePartyType] as const);
    const canViewPayments = can("payment.view", permissions);
    const canViewJournals = can("accounting.view", permissions);
    const initialPaymentHistory: PartyPaymentHistoryState = {
      key: profileHistoryKey,
      records: {},
      loading: {
        receipt: canViewPayments && roles.includes("customer"),
        payment: canViewPayments && roles.includes("vendor"),
      },
      errors: {},
    };
    const initialJournalHistory: PartyJournalHistoryState = {
      key: profileHistoryKey,
      records: null,
      loading: canViewJournals,
      error: "",
    };

    if (canViewPayments) {
      for (const role of roles) {
        const direction = role === "customer" ? "receipt" : "payment";
        void getPaymentDataSource()
          .then((source) =>
            readAllPages(
              (cursor) =>
                source.listPartyPayments(
                  companyId,
                  profilePartyId,
                  role,
                  direction,
                  cursor,
                  controller.signal,
                ),
              controller.signal,
            ),
          )
          .then((rows) => {
            if (!controller.signal.aborted) {
              setLoadedProfilePayments((current) => {
                const state =
                  current?.key === profileHistoryKey
                    ? current
                    : initialPaymentHistory;
                return {
                  ...state,
                  records: { ...state.records, [direction]: rows },
                  loading: { ...state.loading, [direction]: false },
                };
              });
            }
          })
          .catch((caught) => {
            if (!controller.signal.aborted) {
              setLoadedProfilePayments((current) => {
                const state =
                  current?.key === profileHistoryKey
                    ? current
                    : initialPaymentHistory;
                return {
                  ...state,
                  errors: {
                    ...state.errors,
                    [direction]: partyError(caught),
                  },
                  loading: { ...state.loading, [direction]: false },
                };
              });
            }
          });
      }
    }

    if (canViewJournals) {
      void getJournalDataSource()
        .then(async (source) => {
          const records = await Promise.all(
            roles.map((role) =>
              source.listPartyTransactions(
                companyId,
                profilePartyId,
                role,
                controller.signal,
              ),
            ),
          );
          const uniqueRecords = new Map<string, PartyJournalTransaction>();
          for (const record of records.flat()) {
            assertPartyMatch(record.party_id, profilePartyId);
            uniqueRecords.set(record.id, record);
          }
          return [...uniqueRecords.values()];
        })
        .then((records) => {
          if (!controller.signal.aborted) {
            setLoadedProfileJournals({
              ...initialJournalHistory,
              records,
              loading: false,
            });
          }
        })
        .catch((caught) => {
          if (!controller.signal.aborted) {
            setLoadedProfileJournals({
              ...initialJournalHistory,
              error: partyError(caught),
              loading: false,
            });
          }
        });
    }

    return () => controller.abort();
  }, [
    companyId,
    permissions,
    profileHistoryKey,
    profilePartyId,
    profilePartyType,
  ]);

  useEffect(() => {
    if (!confirm && !deleteConfirmRole) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirm(false);
        setDeleteConfirmRole(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirm, deleteConfirmRole]);

  if (loading)
    return (
      <section className="empty-state" role="status">
        Loading party…
      </section>
    );
  if (!id)
    return (
      <section className="empty-state" role="alert">
        <h2 className="party-state-title">Party not found</h2>
        <p>The requested party does not exist in the selected company.</p>
      </section>
    );
  if (error)
    return (
      <section className="empty-state" role="alert">
        <h2 className="party-state-title">Party unavailable</h2>
        <p>{error}</p>
      </section>
    );
  if (!party)
    return (
      <section className="empty-state" role="alert">
        <h2 className="party-state-title">Party not found</h2>
        <p>The requested party does not exist in the selected company.</p>
      </section>
    );

  const manage = can("party.manage", permissions);
  const deleteRoles: PartyKind[] =
    routePartyRole && (party.type === "both" || party.type === routePartyRole)
      ? [routePartyRole]
      : party.type === "both"
        ? ["customer", "vendor"]
        : [party.type];
  const hasActivity = Boolean(
    activity?.sales ||
    activity?.receipts ||
    activity?.receivables ||
    activity?.supplierPayments ||
    activity?.payables,
  );
  const changeStatus = async () => {
    setStatusBusy(true);
    setStatusError("");
    try {
      const source = await getPartyDataSource();
      if (party.is_active) {
        await source.archive(companyId, party.id);
        setParty({ ...party, is_active: false });
        setStatusNotice(`${typeLabel(party.type)} archived successfully.`);
      } else {
        setParty(await source.restore(companyId, party.id));
        setStatusNotice(`${typeLabel(party.type)} restored successfully.`);
      }
      setConfirm(false);
    } catch (caught) {
      setStatusError(partyError(caught));
    } finally {
      setStatusBusy(false);
    }
  };

  const deletePartyRole = async (role: PartyKind) => {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const source = await getPartyDataSource();
      if (role === "customer") {
        await source.deleteCustomer(companyId, party.id);
      } else {
        await source.deleteVendor(companyId, party.id);
      }
      setParty((current) => {
        if (!current) return current;
        if (current.type !== "both") {
          return { ...current, is_active: false };
        }
        return role === "customer"
          ? { ...current, type: "vendor", customer_number: null }
          : { ...current, type: "customer", vendor_number: null };
      });
      setDeleteConfirmRole(null);
      setStatusNotice(
        `${role === "customer" ? "Customer" : "Vendor"} deleted successfully.`,
      );
    } catch (caught) {
      setDeleteError(partyError(caught));
    } finally {
      setDeleteBusy(false);
    }
  };

  const saveSecurityAdvance = async (
    input: SecurityAdvanceInput | null,
  ): Promise<boolean> => {
    setSecurityAdvanceBusy(true);
    setSecurityAdvanceError("");
    setSecurityAdvanceFieldErrors({});
    try {
      const source = await getPartyDataSource();
      const updatedParty = await source.update(companyId, party.id, {
        security_advance: input,
      });
      setParty(updatedParty);
      setStatusNotice(
        input
          ? "Security Advance saved successfully."
          : "Security Advance deleted successfully.",
      );
      return true;
    } catch (caught) {
      setSecurityAdvanceError(partyError(caught));
      if (caught instanceof ApiError) {
        setSecurityAdvanceFieldErrors(caught.errors);
      }
      return false;
    } finally {
      setSecurityAdvanceBusy(false);
    }
  };

  const paymentHistory = (direction: "receipt" | "payment", title: string) => {
    if (!can("payment.view", permissions)) return null;
    const rows = profilePaymentHistory.records[direction] ?? [];
    return (
      <section
        className="party-detail-section"
        aria-labelledby={`party-${direction}-history-title`}
      >
        <div className="party-detail-section-heading">
          <div>
            <h2 id={`party-${direction}-history-title`}>{title}</h2>
            <p>
              {rows.length} {rows.length === 1 ? "record" : "records"}
            </p>
          </div>
        </div>
        {profilePaymentHistory.loading[direction] ? (
          <p className="party-detail-note" role="status">
            Loading {title.toLowerCase()}…
          </p>
        ) : profilePaymentHistory.errors[direction] ? (
          <p className="party-detail-note is-error" role="alert">
            Could not load {title.toLowerCase()}:{" "}
            {profilePaymentHistory.errors[direction]}
          </p>
        ) : rows.length === 0 ? (
          <p className="party-detail-note">No {title.toLowerCase()} found.</p>
        ) : (
          <div className="finance-table-scroll">
            <table
              className="finance-table party-records-table"
              aria-label={`${title} for ${party.display_name}`}
            >
              <thead>
                <tr>
                  <th scope="col">
                    {direction === "receipt" ? "Receipt" : "Payment"}
                  </th>
                  <th scope="col">Date</th>
                  <th scope="col" className="is-numeric">
                    Amount
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link
                        to={`/money/receipts/${encodeURIComponent(row.id)}`}
                      >
                        {row.number ?? row.payment_number ?? `#${row.id}`}
                      </Link>
                    </td>
                    <td>{row.payment_date ?? row.date ?? "—"}</td>
                    <td className="is-numeric">
                      {row.amount === undefined
                        ? "—"
                        : formatIndianRupees(row.amount)}
                    </td>
                    <td>{row.status ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  const journalHistory = () => {
    if (!can("accounting.view", permissions)) return null;
    const rows = profileJournalHistory.records ?? [];
    return (
      <section
        className="party-detail-section"
        aria-labelledby="party-journal-history-title"
      >
        <div className="party-detail-section-heading">
          <div>
            <h2 id="party-journal-history-title">Journal vouchers</h2>
            <p>
              {rows.length} {rows.length === 1 ? "record" : "records"}
            </p>
          </div>
        </div>
        {profileJournalHistory.loading ? (
          <p className="party-detail-note" role="status">
            Loading journal vouchers…
          </p>
        ) : profileJournalHistory.error ? (
          <p className="party-detail-note is-error" role="alert">
            Could not load journal vouchers: {profileJournalHistory.error}
          </p>
        ) : rows.length === 0 ? (
          <p className="party-detail-note">No journal vouchers found.</p>
        ) : (
          <div className="finance-table-scroll">
            <table
              className="finance-table party-records-table"
              aria-label={`Journal vouchers for ${party.display_name}`}
            >
              <thead>
                <tr>
                  <th scope="col">Voucher</th>
                  <th scope="col">Date</th>
                  <th scope="col" className="is-numeric">
                    Amount
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link
                        to={`/accounting/journals/${encodeURIComponent(row.id)}`}
                      >
                        {row.reference_no ?? `#${row.id}`}
                      </Link>
                    </td>
                    <td>{row.date ?? "—"}</td>
                    <td className="is-numeric">
                      {row.amount === undefined
                        ? "—"
                        : formatIndianRupees(row.amount)}
                    </td>
                    <td>{row.status ?? "—"}</td>
                    <td>{row.description ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  return (
    <section className="masters-page party-detail-page">
      {notice ? (
        <div className="party-success-notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      ) : null}
      {statusNotice ? (
        <div className="party-success-notice" role="status" aria-live="polite">
          <span>{statusNotice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setStatusNotice("")}
          >
            ×
          </button>
        </div>
      ) : null}
      <header className="page-header masters-header">
        <div className="party-detail-identity">
          <span className="party-avatar party-avatar-lg" aria-hidden="true">
            {partyInitials(party.display_name)}
          </span>
          <div className="party-detail-title">
            <p className="eyebrow">{typeLabel(party.type)}</p>
            <h2>{party.display_name}</h2>
            <div className="chip-row">
              <span
                className={`master-status ${party.is_active ? "is-active" : "is-archived"}`}
              >
                <span aria-hidden="true">{party.is_active ? "✓" : "—"}</span>
                {statusLabel(party.is_active)}
              </span>
              {party.gstin ? (
                <span className="mono party-detail-gstin">{party.gstin}</span>
              ) : null}
            </div>
          </div>
        </div>
        {manage ? (
          <div className="chip-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                navigate(`/masters/parties/${party.id}/edit`, {
                  state:
                    party.type === "both" ? null : { partyRole: party.type },
                })
              }
            >
              Edit
            </button>
            {deleteRoles.map((role) => (
              <button
                key={role}
                type="button"
                className="danger-button"
                aria-label={`Delete ${role} ${party.display_name}`}
                onClick={() => {
                  setDeleteError("");
                  setDeleteConfirmRole(role);
                }}
              >
                {deleteRoles.length === 1 ? "Delete" : `Delete ${role}`}
              </button>
            ))}
            <button
              type="button"
              className={party.is_active ? "danger-button" : "secondary-button"}
              onClick={() => {
                setStatusError("");
                setConfirm(true);
              }}
            >
              {party.is_active ? "Archive" : "Restore"}
            </button>
          </div>
        ) : null}
      </header>
      <MockModeBanner />
      <div className="party-detail-split">
        <div className="panel detail-grid">
          <h2 className="party-contact-summary-title">
            Contact & registration
          </h2>
          <dl>
            <dt>Legal name</dt>
            <dd>{party.legal_name ?? "—"}</dd>
            <dt>GSTIN</dt>
            <dd className="mono">{party.gstin ?? "—"}</dd>
            <dt>Email</dt>
            <dd>{party.email ?? "—"}</dd>
            <dt>Phone</dt>
            <dd className="mono">{party.phone ?? "—"}</dd>
            <dt>State</dt>
            <dd>
              {states.find((state) => state.code === party.state_code)?.name ??
                party.state_code ??
                "—"}
            </dd>
          </dl>
        </div>
        <section
          className="panel party-detail-section"
          aria-labelledby="party-addresses-title"
        >
          <h2 id="party-addresses-title">Addresses</h2>
          {party.addresses.length ? (
            <div className="party-address-grid">
              {party.addresses.map((address, index) => (
                <article
                  className="party-address-card"
                  key={`${address.type ?? "address"}-${index}`}
                >
                  <h3>
                    {address.type === "billing"
                      ? "Billing Address"
                      : address.type === "shipping"
                        ? "Shipping Address"
                        : "Address"}
                  </h3>
                  {address.name ? <p>{address.name}</p> : null}
                  <address>
                    {addressLines(address, states).map((line, lineIndex) => (
                      <span key={`${lineIndex}-${line}`}>{line}</span>
                    ))}
                  </address>
                </article>
              ))}
            </div>
          ) : (
            <p className="party-detail-note">No addresses are on file.</p>
          )}
        </section>
      </div>
      {stateError ? (
        <p className="party-detail-note" role="status">
          {stateError}
        </p>
      ) : null}
      {party.type === "customer" ? (
        <CustomerSecurityAdvanceCard
          canManage={manage}
          securityAdvance={party.security_advance ?? null}
          busy={securityAdvanceBusy}
          error={securityAdvanceError}
          fieldErrors={securityAdvanceFieldErrors}
          onSave={saveSecurityAdvance}
        />
      ) : null}
      <section
        className="party-detail-section"
        aria-labelledby="party-financial-title"
      >
        <div className="party-detail-section-heading">
          <div>
            <h2 id="party-financial-title">Financial overview</h2>
            <p>Current totals for this party, based on available records.</p>
          </div>
        </div>
        {party.type === "vendor" ? (
          pendingSummaryLoading ? (
            <p className="party-detail-note" role="status">
              Loading financial activity…
            </p>
          ) : pendingSummaryError ? (
            <p className="party-detail-note is-error" role="alert">
              Could not load financial activity: {pendingSummaryError}
            </p>
          ) : pendingSummary ? (
            <VendorFinancialOverview
              summary={pendingSummary}
              permissions={permissions}
            />
          ) : null
        ) : activityLoading ? (
          <p className="party-detail-note" role="status">
            Loading financial activity…
          </p>
        ) : activityError ? (
          <p className="party-detail-note is-error" role="alert">
            Could not load financial activity: {activityError}
          </p>
        ) : activity ? (
          <>
            <div className="party-metric-grid">
              {activity.sales ? (
                <PartyMetric
                  label="Issued sales"
                  amount={activity.sales.total}
                  detail={`${activity.sales.count} issued ${activity.sales.count === 1 ? "invoice" : "invoices"}`}
                />
              ) : null}
              {activity.receipts ? (
                <PartyMetric
                  label="Receipts received"
                  amount={activity.receipts.total}
                  detail={`${activity.receipts.count} posted ${activity.receipts.count === 1 ? "receipt" : "receipts"}`}
                />
              ) : null}
              {activity.receivables ? (
                <PartyMetric
                  label="Outstanding receivable"
                  amount={activity.receivables.total}
                  detail={`${activity.receivables.count} outstanding ${activity.receivables.count === 1 ? "invoice" : "invoices"}`}
                />
              ) : null}
              {activity.receivables ? (
                <PartyMetric
                  label="Overdue receivable"
                  amount={activity.receivables.overdueTotal}
                  detail={`${activity.receivables.overdueCount} overdue ${activity.receivables.overdueCount === 1 ? "invoice" : "invoices"}`}
                />
              ) : null}
              {activity.supplierPayments ? (
                <PartyMetric
                  label="Supplier payments"
                  amount={activity.supplierPayments.total}
                  detail={`${activity.supplierPayments.count} posted ${activity.supplierPayments.count === 1 ? "payment" : "payments"}`}
                />
              ) : null}
              {activity.payables ? (
                <PartyMetric
                  label="Outstanding payable"
                  amount={activity.payables.total}
                  detail={`${activity.payables.count} outstanding ${activity.payables.count === 1 ? "bill" : "bills"}`}
                />
              ) : null}
              {activity.payables ? (
                <PartyMetric
                  label="Overdue payable"
                  amount={activity.payables.overdueTotal}
                  detail={`${activity.payables.overdueCount} overdue ${activity.payables.overdueCount === 1 ? "bill" : "bills"}`}
                />
              ) : null}
            </div>
            {activity.supplierPayments ? (
              <section
                className="party-advance-section"
                aria-labelledby="party-advances-title"
              >
                <h3 id="party-advances-title">Advances</h3>
                <div className="party-metric-grid">
                  <PartyMetric
                    label="Supplier advances available"
                    amount={activity.supplierPayments.advanceTotal}
                    detail={
                      activity.supplierPayments.advanceTotal === null
                        ? `Advance balance unavailable for ${activity.supplierPayments.unavailableAdvanceCount} posted ${activity.supplierPayments.unavailableAdvanceCount === 1 ? "payment" : "payments"}`
                        : `${activity.supplierPayments.advanceCount} ${activity.supplierPayments.advanceCount === 1 ? "payment" : "payments"} with an unallocated balance`
                    }
                  />
                </div>
              </section>
            ) : null}
            {activity.restricted && hasActivity ? (
              <p className="party-detail-note" role="note">
                Some financial statistics are hidden because your role lacks
                access to the related modules.
              </p>
            ) : null}
            {!hasActivity ? (
              <p className="party-detail-note" role="note">
                Financial statistics are unavailable for your permissions.
              </p>
            ) : null}
          </>
        ) : null}
      </section>
      <PartyDocumentsSection
        party={party}
        companyId={companyId}
        permissions={permissions}
        pendingSummaryState={{
          value: pendingSummary,
          loading: pendingSummaryLoading,
          error: pendingSummaryError,
          retry: refreshPendingSummary,
        }}
        onAccountingChange={refreshPartyAccounting}
      />
      {party.type === "customer" || party.type === "both"
        ? paymentHistory("receipt", "Receipts")
        : null}
      {party.type === "vendor" || party.type === "both"
        ? paymentHistory("payment", "Payments")
        : null}
      {journalHistory()}
      {confirm ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="party-confirm-title"
          >
            <h2 id="party-confirm-title">
              {party.is_active ? "Archive this party?" : "Restore this party?"}
            </h2>
            <p>
              {party.is_active
                ? "Archiving marks this record inactive. It is not deleted."
                : "This restores the party to active status."}
            </p>
            {statusError ? (
              <p className="party-detail-note is-error" role="alert">
                {statusError}
              </p>
            ) : null}
            <div className="system-dialog-actions">
              <button
                type="button"
                className="cancel-button"
                disabled={statusBusy}
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={party.is_active ? "danger-button" : "primary-button"}
                disabled={statusBusy}
                onClick={() => void changeStatus()}
              >
                {statusBusy
                  ? party.is_active
                    ? "Archiving…"
                    : "Restoring…"
                  : party.is_active
                    ? "Archive party"
                    : "Restore party"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
      {deleteConfirmRole ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="party-delete-title"
          >
            <h2 id="party-delete-title">Delete this {deleteConfirmRole}?</h2>
            <p>
              {party.type === "both"
                ? `This removes the ${deleteConfirmRole} role from this record.`
                : `This archives this ${deleteConfirmRole} record.`}
            </p>
            {deleteError ? (
              <p className="party-detail-note is-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="system-dialog-actions">
              <button
                type="button"
                className="cancel-button"
                disabled={deleteBusy}
                onClick={() => setDeleteConfirmRole(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={deleteBusy}
                onClick={() => void deletePartyRole(deleteConfirmRole)}
              >
                {deleteBusy ? "Deleting…" : `Delete ${deleteConfirmRole}`}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
