import { useState, type FormEvent } from "react";
import { can, type Permission } from "../../shared/permissions";
import {
  addMoney,
  compareMoney,
  formatIndianRupees,
} from "../../shared/lib/money";
import "./accounting.css";

type Props = { permissions: Permission[] };

type Account = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  parent_id: string | null;
  is_group: boolean;
  is_active: boolean;
};

const accounts: Account[] = [
  {
    id: "1",
    code: "1000",
    name: "Cash and bank",
    type: "asset",
    parent_id: null,
    is_group: true,
    is_active: true,
  },
  {
    id: "2",
    code: "1001",
    name: "Cash",
    type: "asset",
    parent_id: "1",
    is_group: false,
    is_active: true,
  },
  {
    id: "3",
    code: "2000",
    name: "Trade payables",
    type: "liability",
    parent_id: null,
    is_group: true,
    is_active: true,
  },
  {
    id: "4",
    code: "2001",
    name: "Vendor payables",
    type: "liability",
    parent_id: "3",
    is_group: false,
    is_active: true,
  },
  {
    id: "5",
    code: "4000",
    name: "Sales",
    type: "income",
    parent_id: null,
    is_group: true,
    is_active: true,
  },
  {
    id: "6",
    code: "4001",
    name: "Domestic sales",
    type: "income",
    parent_id: "5",
    is_group: false,
    is_active: true,
  },
];

type Journal = {
  id: string;
  number: string | null;
  entry_date: string;
  reference: string;
  narration: string;
  status: "draft" | "posted";
  lines: Array<{ account_id: string; debit: string; credit: string }>;
};

const initialJournals: Journal[] = [
  {
    id: "jv-1",
    number: "JV-2026-27-000001",
    entry_date: "2026-04-02",
    reference: "Opening-1",
    narration: "Initial funds",
    status: "posted",
    lines: [
      { account_id: "2", debit: "100.00", credit: "0.00" },
      { account_id: "6", debit: "0.00", credit: "100.00" },
    ],
  },
  {
    id: "jv-2",
    number: null,
    entry_date: "2026-04-12",
    reference: "DRAFT-1",
    narration: "Sample draft journal",
    status: "draft",
    lines: [
      { account_id: "2", debit: "50.00", credit: "0.00" },
      { account_id: "4", debit: "0.00", credit: "50.00" },
    ],
  },
];

const periodLocks = [
  {
    id: "lock-1",
    start_date: "2026-04-01",
    end_date: "2026-04-30",
    reason: "Month-end close",
  },
];

export function AccountingPage({ permissions }: Props) {
  const [tab, setTab] = useState<"accounts" | "journals" | "trial" | "locks">(
    "accounts",
  );
  const manage = can("accounting.manage", permissions);
  return (
    <section className="accounting-page">
      <header className="page-header">
        <p className="eyebrow">Payments</p>
        <h1 tabIndex={-1}>Payments</h1>
      </header>
      <div className="detail-tabs" role="tablist" aria-label="Payment sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "accounts"}
          onClick={() => setTab("accounts")}
        >
          Chart of accounts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "journals"}
          onClick={() => setTab("journals")}
        >
          Journals
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "trial"}
          onClick={() => setTab("trial")}
        >
          Trial balance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "locks"}
          onClick={() => setTab("locks")}
        >
          Period locks
        </button>
      </div>
      {tab === "accounts" ? <AccountsPanel manage={manage} /> : null}
      {tab === "journals" ? <JournalsPanel manage={manage} /> : null}
      {tab === "trial" ? <TrialBalancePanel /> : null}
      {tab === "locks" ? <PeriodLocksPanel manage={manage} /> : null}
    </section>
  );
}

function AccountsPanel({ manage }: { manage: boolean }) {
  const [query, setQuery] = useState("");
  const [ledgerId, setLedgerId] = useState<string | null>(null);
  const filtered = accounts.filter((account) =>
    `${account.code} ${account.name}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const ledgerAccount = accounts.find((account) => account.id === ledgerId);
  return (
    <>
      <div className="account-toolbar">
        <label>
          <span>Search code or name</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {manage ? (
          <button type="button" className="primary-button" disabled>
            New account
          </button>
        ) : null}
      </div>
      <div className="panel table-panel">
        <table className="account-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Type</th>
              <th>Kind</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Ledger</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((account) => (
              <tr key={account.id}>
                <td className="mono">{account.code}</td>
                <td>{account.name}</td>
                <td>{account.type}</td>
                <td>{account.is_group ? "Group" : "Leaf"}</td>
                <td>
                  <span
                    className={`master-status ${account.is_active ? "is-active" : "is-archived"}`}
                  >
                    {account.is_active ? "Active" : "Archived"}
                  </span>
                </td>
                <td>
                  {account.is_group ? null : (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setLedgerId(account.id)}
                    >
                      View ledger
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ledgerAccount ? (
        <aside
          className="panel ledger-panel"
          aria-label={`${ledgerAccount.name} ledger`}
        >
          <div className="ledger-header">
            <h2>{ledgerAccount.name} ledger</h2>
            <button
              type="button"
              className="ghost-button"
              onClick={() => setLedgerId(null)}
            >
              Close
            </button>
          </div>
          <p className="field-hint">
            Posted entries only. Cursor pagination is used for more rows.
          </p>
          <table className="account-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Document</th>
                <th>Debit</th>
                <th>Credit</th>
                <th>Running balance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>2026-04-02</td>
                <td>{ledgerAccount.id === "2" ? "JV-2026-27-000001" : "—"}</td>
                <td>{ledgerAccount.id === "2" ? "₹ 100.00" : "—"}</td>
                <td>—</td>
                <td>₹ 100.00 Dr</td>
              </tr>
            </tbody>
          </table>
        </aside>
      ) : null}
    </>
  );
}

function JournalsPanel({ manage }: { manage: boolean }) {
  const [journals, setJournals] = useState(initialJournals);
  const [newOpen, setNewOpen] = useState(false);
  const [entryDate, setEntryDate] = useState("2026-04-15");
  const [reference, setReference] = useState("");
  const [narration, setNarration] = useState("");
  const [debit, setDebit] = useState("");
  const [credit, setCredit] = useState("");
  const [error, setError] = useState("");
  const debitAccount = accounts.find((account) => account.id === "2");
  const creditAccount = accounts.find((account) => account.id === "4");
  const validAmount = /^\d+(?:\.\d{1,2})?$/;
  const isBalanced =
    validAmount.test(debit) &&
    validAmount.test(credit) &&
    compareMoney(debit, credit) === 0;

  const createDraft = (event: FormEvent) => {
    event.preventDefault();
    if (!debit || !credit) {
      setError("Enter both a debit and a credit.");
      return;
    }
    setJournals((current) => [
      ...current,
      {
        id: `jv-${current.length + 1}`,
        number: null,
        entry_date: entryDate,
        reference: reference || "DRAFT",
        narration,
        status: "draft",
        lines: [
          { account_id: debitAccount?.id ?? "2", debit, credit: "0.00" },
          { account_id: creditAccount?.id ?? "4", debit: "0.00", credit },
        ],
      },
    ]);
    setNewOpen(false);
    setError("");
  };

  const post = (id: string) => {
    setJournals((current) =>
      current.map((journal) => {
        if (journal.id !== id) return journal;
        const debits = journal.lines.map((line) => line.debit);
        const credits = journal.lines.map((line) => line.credit);
        if (compareMoney(addMoney(...debits), addMoney(...credits)) !== 0) {
          setError("Posting requires exact debit and credit equality.");
          return journal;
        }
        return {
          ...journal,
          status: "posted",
          number: `JV-2026-27-${String(current.length + 1).padStart(6, "0")}`,
        };
      }),
    );
  };

  return (
    <>
      {manage ? (
        <div className="account-toolbar">
          <button
            type="button"
            className="primary-button"
            onClick={() => setNewOpen(true)}
          >
            Create draft journal
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}
      <div className="panel table-panel">
        <table className="account-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Date</th>
              <th>Reference</th>
              <th>Status</th>
              <th>Debit</th>
              <th>Credit</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {journals.map((journal) => {
              const debitTotal = addMoney(
                ...journal.lines.map((line) => line.debit),
              );
              const creditTotal = addMoney(
                ...journal.lines.map((line) => line.credit),
              );
              return (
                <tr key={journal.id}>
                  <td className="mono">{journal.number ?? "Draft"}</td>
                  <td>{journal.entry_date}</td>
                  <td>{journal.reference}</td>
                  <td>
                    <span
                      className={`master-status ${journal.status === "posted" ? "is-active" : "is-archived"}`}
                    >
                      {journal.status === "posted" ? "Issued" : journal.status}
                    </span>
                  </td>
                  <td>{formatIndianRupees(debitTotal)}</td>
                  <td>{formatIndianRupees(creditTotal)}</td>
                  <td>
                    {manage && journal.status === "draft" ? (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => post(journal.id)}
                      >
                        Post
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {newOpen ? (
        <div className="system-dialog-backdrop">
          <section
            className="system-idle-dialog journal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="journal-title"
          >
            <h2 id="journal-title">Create draft journal</h2>
            <form onSubmit={createDraft}>
              <div className="form-grid">
                <label>
                  <span>Entry date</span>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(event) => setEntryDate(event.target.value)}
                  />
                </label>
                <label>
                  <span>Reference</span>
                  <input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                  />
                </label>
                <label>
                  <span>Narration</span>
                  <input
                    value={narration}
                    onChange={(event) => setNarration(event.target.value)}
                  />
                </label>
                <label>
                  <span>Debit account</span>
                  <select>
                    <option>
                      {debitAccount?.code} - {debitAccount?.name}
                    </option>
                  </select>
                </label>
                <label>
                  <span>Debit amount</span>
                  <input
                    className="mono"
                    inputMode="decimal"
                    value={debit}
                    onChange={(event) => setDebit(event.target.value)}
                    placeholder="0.00"
                  />
                </label>
                <label>
                  <span>Credit account</span>
                  <select>
                    <option>
                      {creditAccount?.code} - {creditAccount?.name}
                    </option>
                  </select>
                </label>
                <label>
                  <span>Credit amount</span>
                  <input
                    className="mono"
                    inputMode="decimal"
                    value={credit}
                    onChange={(event) => setCredit(event.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <p
                className={
                  isBalanced ? "field-hint success-text" : "field-hint"
                }
              >
                {isBalanced
                  ? "Debit and credit are balanced."
                  : "Drafts may be saved before balancing."}
              </p>
              <div className="system-dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setNewOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button">
                  Save draft
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}

function TrialBalancePanel() {
  const [asOfDate, setAsOfDate] = useState("2026-04-30");
  const rows = [
    { code: "1001", name: "Cash", debit: "150.00", credit: "0.00" },
    { code: "2001", name: "Vendor payables", debit: "0.00", credit: "50.00" },
    { code: "4001", name: "Domestic sales", debit: "0.00", credit: "100.00" },
  ];
  const totalDebit = addMoney(...rows.map((row) => row.debit));
  const totalCredit = addMoney(...rows.map((row) => row.credit));
  return (
    <div>
      <div className="account-toolbar">
        <label>
          <span>As of date</span>
          <input
            type="date"
            value={asOfDate}
            onChange={(event) => setAsOfDate(event.target.value)}
          />
        </label>
      </div>
      <div className="trial-summary" aria-label="Trial balance summary">
        <div>
          <span>Debit</span>
          <strong>{formatIndianRupees(totalDebit)}</strong>
        </div>
        <div>
          <span>Credit</span>
          <strong>{formatIndianRupees(totalCredit)}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong>
            {compareMoney(totalDebit, totalCredit) === 0
              ? "Balanced"
              : "Out of balance"}
          </strong>
        </div>
      </div>
      <div className="panel table-panel">
        <table className="account-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th>Debit</th>
              <th>Credit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code}>
                <td className="mono">{row.code}</td>
                <td>{row.name}</td>
                <td>{formatIndianRupees(row.debit)}</td>
                <td>{formatIndianRupees(row.credit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PeriodLocksPanel({ manage }: { manage: boolean }) {
  const [locks, setLocks] = useState(periodLocks);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const addLock = (event: FormEvent) => {
    event.preventDefault();
    if (!startDate || !endDate || !reason) {
      setError("Start date, end date, and reason are required.");
      return;
    }
    if (endDate < startDate) {
      setError("The end date cannot precede the start date.");
      return;
    }
    if (
      locks.some(
        (lock) => startDate <= lock.end_date && endDate >= lock.start_date,
      )
    ) {
      setError("The lock range overlaps an existing lock.");
      return;
    }
    setLocks((current) => [
      ...current,
      {
        id: `lock-${current.length + 1}`,
        start_date: startDate,
        end_date: endDate,
        reason,
      },
    ]);
    setError("");
  };
  return (
    <>
      {manage ? (
        <form className="panel period-lock-form" onSubmit={addLock}>
          <h2>Add period lock</h2>
          {error ? (
            <div className="error-box" role="alert">
              {error}
            </div>
          ) : null}
          <div className="form-grid">
            <label>
              <span>Start date</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </label>
            <label>
              <span>End date</span>
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </label>
            <label>
              <span>Reason</span>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            <button type="submit" className="primary-button">
              Create lock
            </button>
          </div>
        </form>
      ) : null}
      <div className="panel table-panel">
        <table className="account-table">
          <thead>
            <tr>
              <th>Start</th>
              <th>End</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {locks.map((lock) => (
              <tr key={lock.id}>
                <td>{lock.start_date}</td>
                <td>{lock.end_date}</td>
                <td>{lock.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
