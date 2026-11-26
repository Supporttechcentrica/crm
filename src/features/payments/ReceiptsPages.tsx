import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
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
import {
  getPaymentDataSource,
  type Payment,
  type OutstandingRow,
} from "./paymentDataSource";
import {
  allocateOldestFirst,
  type ReceiptInvoice,
} from "../prototypes/receiptAllocation";
import { MockModeBanner } from "../masters/MockModeBanner";
import "../prototypes/receipt.css";

type Props = { companyId: string; permissions: Permission[] };

export function ReceiptsListPage({ companyId, permissions }: Props) {
  const [searchParams] = useSearchParams();
  const manage = can("payment.manage", permissions);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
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
      .then((result) => !controller.signal.aborted && setPayments(result.data))
      .catch(
        (caught) => !controller.signal.aborted && setError(errorText(caught)),
      )
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [companyId, searchParams]);
  return (
    <section className="receipt-page">
      <MockModeBanner />
      <header className="page-header">
        <div>
          <p className="eyebrow">Money</p>
          <h1>Receipts</h1>
        </div>
        {manage ? (
          <Link className="primary-button" to="/money/receipts/new">
            New receipt
          </Link>
        ) : null}
      </header>
      {loading ? (
        <div role="status">Loading receipts…</div>
      ) : error ? (
        <div role="alert">{error}</div>
      ) : payments.length === 0 ? (
        <div className="receipt-state-panel">
          <h2>No receipts</h2>
          {manage ? (
            <Link className="primary-button" to="/money/receipts/new">
              New receipt
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="receipt-table-scroll">
          <table className="receipt-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Reference</th>
                <th className="receipt-numeric">Amount</th>
                <th className="receipt-numeric">Allocated</th>
                <th className="receipt-numeric">Advance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link to={`/money/receipts/${encodeURIComponent(row.id)}`}>
                      {row.number ?? row.payment_number}
                    </Link>
                  </td>
                  <td>{row.payment_date ?? row.date}</td>
                  <td>{row.party?.display_name ?? row.party_id}</td>
                  <td>{row.payment_method ?? row.method}</td>
                  <td>{row.reference ?? "—"}</td>
                  <td className="receipt-numeric">
                    {formatIndianRupees(row.amount ?? "0.00")}
                  </td>
                  <td className="receipt-numeric">
                    {formatIndianRupees(row.allocated_amount ?? "0.00")}
                  </td>
                  <td className="receipt-numeric">
                    {formatIndianRupees(row.unallocated_amount ?? "0.00")}
                  </td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
  const [busy, setBusy] = useState(false);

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

  const allocationTotal = Object.values(allocateValues)
    .filter((value) => /^\d+(?:\.\d{1,2})?$/.test(value))
    .reduce((sum, value) => addMoney(sum, value), "0.00");
  const advance = payment?.unallocated_amount ?? "0.00";
  const saveAllocation = async () => {
    if (!id || !payment || busy) return;
    if (compareMoney(allocationTotal, advance) > 0) {
      setSaveError(`Cannot exceed advance of ${advance}`);
      return;
    }
    setBusy(true);
    setSaveError("");
    try {
      const source = await getPaymentDataSource();
      const result = await source.allocateAdvance(companyId, id, {
        financial_year_id: String(payment.financial_year_id ?? ""),
        allocation_date: allocateDate,
        allocations: Object.entries(allocateValues).flatMap(
          ([document_id, amount]) =>
            amount.trim() ? [{ document_id, amount }] : [],
        ),
      });
      setPayment(result);
      setAllocateOpen(false);
      setAllocateValues({});
    } catch (caught) {
      setSaveError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <section role="status">Loading receipt…</section>;
  if (error) return <section role="alert">{error}</section>;
  if (!payment) return <section role="alert">Receipt not found.</section>;
  return (
    <section className="receipt-page">
      <MockModeBanner />
      <header className="page-header">
        <div>
          <p className="eyebrow">Receipt</p>
          <h1>{payment.number ?? payment.payment_number}</h1>
        </div>
      </header>
      <section className="receipt-card">
        <dl className="receipt-customer-facts">
          <div>
            <dt>Receipt date</dt>
            <dd>{payment.payment_date ?? payment.date}</dd>
          </div>
          <div>
            <dt>Customer</dt>
            <dd>{payment.party?.display_name ?? payment.party_id}</dd>
          </div>
          <div>
            <dt>Method</dt>
            <dd>{payment.payment_method ?? payment.method}</dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd>{payment.reference ?? "—"}</dd>
          </div>
          <div>
            <dt>Deposit account</dt>
            <dd>{payment.account?.name ?? payment.account_id ?? "—"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{payment.status}</dd>
          </div>
        </dl>
      </section>
      <aside className="receipt-summary-bar" aria-label="Receipt summary">
        <div className="receipt-summary-value">
          <span>Received</span>
          <strong>{formatIndianRupees(payment.amount ?? "0.00")}</strong>
        </div>
        <div className="receipt-summary-value">
          <span>Allocated</span>
          <strong>
            {formatIndianRupees(payment.allocated_amount ?? "0.00")}
          </strong>
        </div>
        <div className="receipt-summary-value">
          <span>Advance</span>
          <strong>
            {formatIndianRupees(payment.unallocated_amount ?? "0.00")}
          </strong>
        </div>
      </aside>
      <section className="receipt-card">
        <h2>Allocations</h2>
        <table className="receipt-table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th className="receipt-numeric">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(payment.allocations ?? []).map((row, index) => (
              <tr key={row.id ?? row.document_id ?? index}>
                <td>
                  <Link
                    to={`/invoices/${encodeURIComponent(row.document_id ?? row.invoice_id ?? "")}`}
                  >
                    {row.document_number ??
                      row.number ??
                      row.document_id ??
                      row.invoice_id}
                  </Link>
                </td>
                <td className="receipt-numeric">
                  {formatIndianRupees(row.amount ?? "0.00")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="receipt-card">
        <h2>Posted journal</h2>
        <p>
          {payment.journal?.number ?? "—"} ·{" "}
          {payment.journal?.status ?? "posted"}
        </p>
      </section>
      <p>Posted receipts cannot be edited or deleted.</p>
      {manage &&
      compareMoney(payment.unallocated_amount ?? "0.00", "0.00") > 0 ? (
        <button
          type="button"
          className="secondary-button"
          onClick={() => setAllocateOpen(true)}
        >
          Allocate advance
        </button>
      ) : null}
      {allocateOpen ? (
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
          <table className="receipt-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Balance</th>
                <th>Allocate</th>
              </tr>
            </thead>
            <tbody>
              {outstanding.map((row) => {
                const documentId = String(
                  row.document_id ?? row.invoice_id ?? row.id,
                );
                const balance = row.balance ?? "0.00";
                return (
                  <tr key={documentId}>
                    <td>
                      <Link to={`/invoices/${encodeURIComponent(documentId)}`}>
                        {row.document_number ?? row.number}
                      </Link>
                    </td>
                    <td>{formatIndianRupees(balance)}</td>
                    <td>
                      <input
                        aria-label={`Allocate to ${row.document_number ?? row.number}`}
                        value={allocateValues[documentId] ?? ""}
                        onChange={(event) =>
                          setAllocateValues((current) => ({
                            ...current,
                            [documentId]: event.target.value,
                          }))
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
              disabled={busy || compareMoney(allocationTotal, advance) > 0}
              onClick={() => void saveAllocation()}
            >
              Allocate
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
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

export function ReceiptFormPage({ companyId, permissions }: Props) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const manage = can("payment.manage", permissions);
  const accounting = can("accounting.view", permissions);
  const today = new Date().toISOString().slice(0, 10);
  const [partyQuery, setPartyQuery] = useState("");
  const [parties, setParties] = useState<Party[]>([]);
  const [party, setParty] = useState<Party | null>(null);
  const [partyId, setPartyId] = useState(params.get("party_id") ?? "");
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
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [accountId, setAccountId] = useState("");
  const [method, setMethod] = useState<"bank_transfer">("bank_transfer");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(params.get("amount") ?? "");
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<ReceiptInvoice[]>([]);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [attemptKey, setAttemptKey] = useState("");
  const [attemptBody, setAttemptBody] = useState("");
  const [conflict, setConflict] = useState("");
  const [retrySeconds, setRetrySeconds] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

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
    if (!partyQuery.trim() || partyQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getPartyDataSource()
        .then((source) =>
          source.list(
            companyId,
            {
              q: partyQuery,
              is_active: true,
              per_page: 25,
              page: 1,
            },
            controller.signal,
          ),
        )
        .then(
          (result) =>
            !controller.signal.aborted &&
            setParties(
              result.data.filter(
                (row) => row.type === "customer" || row.type === "both",
              ),
            ),
        )
        .catch(
          (caught) => !controller.signal.aborted && setError(errorText(caught)),
        );
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [companyId, partyQuery]);

  useEffect(() => {
    if (!accounting) return;
    void getPaymentDataSource()
      .then((source) => source.depositAccounts(companyId))
      .then(setAccounts)
      .catch((caught) => setError(errorText(caught)));
  }, [companyId, accounting]);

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
      .then(
        (result) =>
          !controller.signal.aborted &&
          setInvoices(result.data.map(normalizeOutstandingRow)),
      )
      .catch(
        (caught) => !controller.signal.aborted && setError(errorText(caught)),
      );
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
    if (compareMoney(value, invoice.balance) > 0) return [];
    return [value];
  });
  const amountValid =
    /^\d+(?:\.\d{1,2})?$/.test(amount) && compareMoney(amount, "0") > 0;
  const allocated = validAllocations.length
    ? addMoney(...validAllocations)
    : "0.00";
  const unallocated = amountValid ? subtractMoney(amount, allocated) : "0.00";
  const over = amountValid && compareMoney(allocated, amount) > 0;
  const overAmount = over ? subtractMoney(allocated, amount) : "0.00";
  const preselectedInvoice = params.get("invoice_id");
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
    if (!accountId) nextErrors.account_id = "Select a deposit account.";
    if (!reference.trim())
      nextErrors.reference = "Reference is required for bank transfer.";
    if (!amountValid)
      nextErrors.amount = "Enter a valid amount greater than zero.";
    if (over)
      nextErrors.allocations = `Allocated amount exceeds the receipt by Rs ${overAmount.replace(/^(-)?/, "").replace(/\\.00$/, "")}`;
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
      account_id: accountId,
      payment_method: "bank_transfer" as const,
      reference: reference.trim(),
      amount,
      allocations: Object.entries(allocations).flatMap(
        ([document_id, allocationAmount]) =>
          allocationAmount.trim()
            ? [{ document_id, amount: allocationAmount }]
            : [],
      ),
    };
    const serialized = JSON.stringify(body);
    const key =
      attemptKey && attemptBody === serialized
        ? attemptKey
        : (globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 32) ??
          `receipt-${Date.now()}`);
    setAttemptKey(key);
    setAttemptBody(serialized);
    try {
      const source = await getPaymentDataSource();
      const payment = await source.createReceipt(companyId, body, key);
      navigate(`/money/receipts/${encodeURIComponent(payment.id)}`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) setConflict(caught.message);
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
        setError(caught.status === 422 ? "" : caught.message);
      } else setError(errorText(caught));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <section className="receipt-page" aria-label="Receipt allocation">
      <MockModeBanner />
      {error ? (
        <div className="receipt-error-summary" role="alert" ref={summaryRef}>
          <p>{error}</p>
        </div>
      ) : null}
      {Object.keys(fieldErrors).length ? (
        <div
          className="receipt-error-summary"
          role="alert"
          tabIndex={-1}
          ref={summaryRef}
        >
          <h2>Fix receipt fields before continuing</h2>
          <ul>
            {Object.entries(fieldErrors).map(([field, message]) => (
              <li key={field}>
                <a href={`#receipt-${field}`}>{message}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form className="receipt-form" onSubmit={submit} noValidate>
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
              <input
                id="receipt-party-search"
                value={partyQuery}
                onChange={(event) => setPartyQuery(event.target.value)}
                placeholder="Search customer (at least 2 characters)"
              />
              {partyQuery.length >= 2 ? (
                <select
                  aria-label="Customer"
                  value={partyId}
                  onChange={(event) => {
                    setPartyId(event.target.value);
                    setAllocations({});
                  }}
                >
                  <option value="">Select a customer</option>
                  {parties.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.display_name}
                    </option>
                  ))}
                </select>
              ) : null}
            </label>
            {party ? (
              <dl className="receipt-customer-facts">
                <div>
                  <dt>GSTIN</dt>
                  <dd className="receipt-monospace">{party.gstin ?? "—"}</dd>
                </div>
                <div>
                  <dt>State</dt>
                  <dd>{party.state_code ?? "—"}</dd>
                </div>
              </dl>
            ) : null}
            <label className="receipt-field">
              <span>Receipt date</span>
              <input
                id="receipt-payment_date"
                type="date"
                value={receiptDate}
                onChange={(event) => setReceiptDate(event.target.value)}
              />
            </label>
            <label className="receipt-field">
              <span>Financial year</span>
              <select
                id="receipt-financial_year_id"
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
            <label className="receipt-field">
              <span>Deposit account</span>
              <select
                id="receipt-account_id"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                disabled={!accounting}
              >
                <option value="">Select deposit account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
              {!accounting ? (
                <small>
                  You need accounting access to choose the deposit account
                </small>
              ) : null}
            </label>
            <label className="receipt-field">
              <span>Payment method</span>
              <select
                id="receipt-payment_method"
                value={method}
                onChange={(event) =>
                  setMethod(event.target.value as "bank_transfer")
                }
              >
                <option value="bank_transfer">Bank transfer</option>
              </select>
            </label>
            <label className="receipt-field">
              <span>Reference</span>
              <input
                id="receipt-reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </label>
            <label className="receipt-field">
              <span>Amount (Rs)</span>
              <input
                id="receipt-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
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
              </div>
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
                  Allocate oldest first
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setAllocations({})}
                >
                  Clear allocations
                </button>
              </div>
            </div>
            {invoices.length === 0 ? (
              <div className="receipt-state-panel">
                <h3>No outstanding invoices</h3>
                <p>Select a customer to review outstanding invoices.</p>
              </div>
            ) : (
              <div className="receipt-table-scroll">
                <table className="receipt-table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Date</th>
                      <th>Due date</th>
                      <th className="receipt-numeric">Total</th>
                      <th className="receipt-numeric">Balance</th>
                      <th>Allocate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => {
                      const value = allocations[invoice.id] ?? "";
                      const rowError =
                        value &&
                        (!/^\d+(?:\.\d{1,2})?$/.test(value) ||
                          compareMoney(value, invoice.balance) > 0)
                          ? `Cannot exceed balance of Rs ${invoice.balance}`
                          : "";
                      return (
                        <tr key={invoice.id}>
                          <td className="receipt-monospace">
                            <Link
                              to={`/invoices/${encodeURIComponent(invoice.id)}`}
                            >
                              {invoice.number}
                            </Link>
                          </td>
                          <td>{invoice.invoiceDate}</td>
                          <td>{invoice.dueDate}</td>
                          <td className="receipt-numeric">
                            {formatIndianRupees(invoice.total)}
                          </td>
                          <td className="receipt-numeric">
                            {formatIndianRupees(invoice.balance)}
                          </td>
                          <td>
                            <label
                              className="sr-only"
                              htmlFor={`receipt-allocation-${invoice.id}`}
                            >
                              Allocate to {invoice.number}
                            </label>
                            <input
                              id={`receipt-allocation-${invoice.id}`}
                              className="receipt-allocation-input"
                              inputMode="decimal"
                              value={value}
                              onChange={(event) =>
                                setAllocations((current) => ({
                                  ...current,
                                  [invoice.id]: event.target.value,
                                }))
                              }
                            />
                            {rowError ? (
                              <small className="receipt-field-error">
                                {rowError}
                              </small>
                            ) : null}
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
          className={`receipt-summary-bar${over ? " is-over" : ""}`}
          aria-label="Receipt summary"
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
              i <strong>Advance.</strong> This amount will be held as an advance
              on the customer&apos;s account.
            </p>
          ) : over ? (
            <p className="receipt-summary-message" role="alert">
              ! Allocated amount exceeds the receipt by Rs {overAmount}.
            </p>
          ) : null}
        </aside>
        <footer className="receipt-action-bar">
          <div>
            <Link className="secondary-button" to="/money/receipts">
              Cancel
            </Link>
          </div>
          <button
            type="submit"
            className="primary-button"
            disabled={!manage || !accounting || busy || over}
          >
            Save receipt
          </button>
        </footer>
      </form>
      {confirm ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-confirm-title"
          className="receipt-result"
        >
          <h2 id="receipt-confirm-title">Post receipt</h2>
          <p>
            This posts the receipt to the ledger and cannot be edited or
            deleted. Allocated invoices will show the new balance.
          </p>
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
          {retrySeconds > 0 ? <p>Retry available in {retrySeconds}s</p> : null}
          <div className="receipt-allocation-actions">
            <button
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
              Confirm
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
