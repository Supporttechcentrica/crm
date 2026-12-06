import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { can, type Permission } from "../../shared/permissions";
import { taxRateInputSchema } from "../../shared/api/masterSchemas.mjs";
import {
  getReferenceDataSource,
  type ReferenceDataSource,
  type TaxRate,
  type TaxRateInput,
} from "./referenceDataSource";
import { MockModeBanner } from "./MockModeBanner";
import "./masters.css";
import "./taxRates.css";

type Props = { permissions: Permission[]; companyId: string };
type TaxRateForm = {
  name: string;
  type: TaxRateInput["type"];
  rate: string;
  effective_from: string;
  effective_to: string;
};

const pageParams = { page: 1, per_page: 100 };
const emptyForm: TaxRateForm = {
  name: "",
  type: "gst",
  rate: "",
  effective_from: "",
  effective_to: "",
};

function errorMessage(error: unknown): string {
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

function statusLabel(active: boolean) {
  return active ? "Active" : "Archived";
}

function dateInputValue(value?: string | null) {
  return value?.slice(0, 10) ?? "";
}

function formatTaxDate(value: string) {
  const dateValue = dateInputValue(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  if (!match) return value;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function ReferenceDataPage({ permissions, companyId }: Props) {
  const manage = can("master.manage", permissions);
  const [sourceRetry, setSourceRetry] = useState(0);
  const [sourceState, setSourceState] = useState<{
    attempt: number;
    source?: ReferenceDataSource;
    error?: string;
  }>({ attempt: -1 });
  const [listState, setListState] = useState<{
    key: string;
    rows: TaxRate[];
    error?: string;
  } | null>(null);
  const [actionError, setActionError] = useState("");
  const [reload, setReload] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [confirmRow, setConfirmRow] = useState<TaxRate | null>(null);
  const [editing, setEditing] = useState<TaxRate | null>(null);
  const [form, setForm] = useState<TaxRateForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const currentSourceState =
    sourceState.attempt === sourceRetry ? sourceState : null;
  const source = currentSourceState?.source ?? null;
  const sourceError = currentSourceState?.error ?? "";
  const requestKey = `${companyId}:${sourceRetry}:${reload}`;
  const currentListState = listState?.key === requestKey ? listState : null;
  const rows = currentListState?.rows ?? [];
  const filteredRows = rows.filter(
    (row) =>
      (typeFilter === "all" || row.type === typeFilter) &&
      (statusFilter === "all" ||
        (statusFilter === "active" ? row.is_active : !row.is_active)),
  );
  const activeCount = rows.filter((row) => row.is_active).length;
  const taxTypeCount = new Set(rows.map((row) => row.type)).size;
  const loading =
    !currentSourceState || (Boolean(source) && currentListState === null);
  const error = actionError || sourceError || currentListState?.error || "";

  useEffect(() => {
    let active = true;
    void getReferenceDataSource()
      .then((value) => {
        if (active) {
          setSourceState({ attempt: sourceRetry, source: value });
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setSourceState({
            attempt: sourceRetry,
            error: errorMessage(caught),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [sourceRetry]);

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    void source
      .listTaxRates(companyId, pageParams, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setListState({ key: requestKey, rows: result.data });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setListState({
            key: requestKey,
            rows: [],
            error: errorMessage(caught),
          });
        }
      });
    return () => controller.abort();
  }, [companyId, requestKey, source]);

  useEffect(() => {
    if (!confirmRow) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmRow(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmRow]);

  useEffect(() => {
    if (!showForm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowForm(false);
        setEditing(null);
        setFieldErrors({});
        setActionError("");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showForm]);

  const startCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFieldErrors({});
    setActionError("");
    setShowForm(true);
  };

  const startEdit = (row: TaxRate) => {
    setEditing(row);
    setForm({
      name: row.name,
      type: row.type,
      rate: row.rate,
      effective_from: dateInputValue(row.effective_from),
      effective_to: dateInputValue(row.effective_to),
    });
    setFieldErrors({});
    setActionError("");
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditing(null);
    setFieldErrors({});
    setActionError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    const parsed = taxRateInputSchema.safeParse({
      ...form,
      effective_from: form.effective_from || null,
      effective_to: form.effective_to || null,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        nextErrors[key] = [...(nextErrors[key] ?? []), issue.message];
      }
      setFieldErrors(nextErrors);
      return;
    }
    if (!source) {
      setActionError("Tax rates are not ready. Retry before saving.");
      return;
    }

    try {
      if (editing) {
        await source.updateTaxRate(companyId, editing.id, parsed.data);
      } else {
        await source.createTaxRate(companyId, parsed.data);
      }
      setActionError("");
      setShowForm(false);
      setEditing(null);
      setReload((value) => value + 1);
    } catch (caught) {
      setActionError(errorMessage(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.errors);
    }
  };

  const toggleArchive = async (row: TaxRate) => {
    if (!source) return;
    setActionError("");
    try {
      if (row.is_active) {
        await source.archiveTaxRate(companyId, row.id);
      } else {
        await source.restoreTaxRate(companyId, row.id);
      }
      setActionError("");
      setReload((value) => value + 1);
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  };

  return (
    <section className="masters-page party-list-page tax-rates-page">
      <header className="tax-rates-header">
        <div className="tax-rates-heading">
          <span className="tax-rates-eyebrow">Tax master</span>
          <h2>Manage tax rates</h2>
          <p>Configure GST, cess, TDS, and TCS rates used by transactions.</p>
        </div>
        {manage && (
          <button
            type="button"
            className="primary-button"
            onClick={startCreate}
          >
            <span aria-hidden="true">+</span>
            Add tax rate
          </button>
        )}
      </header>
      <MockModeBanner />

      <div className="tax-rates-overview" aria-label="Tax rate summary">
        <div className="tax-rates-stat">
          <span>Total rates</span>
          <strong>{loading ? "—" : rows.length}</strong>
        </div>
        <div className="tax-rates-stat">
          <span>Active</span>
          <strong>{loading ? "—" : activeCount}</strong>
        </div>
        <div className="tax-rates-stat">
          <span>Tax types</span>
          <strong>{loading ? "—" : taxTypeCount}</strong>
        </div>
      </div>

      {error && (
        <div className="notice-box notice-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setActionError("");
              if (source) setReload((value) => value + 1);
              else setSourceRetry((value) => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}

      {showForm && (
        <form
          className="panel master-form tax-rates-form"
          onSubmit={submit}
          noValidate
        >
          <h2>{editing ? "Edit tax rate" : "Add tax rate"}</h2>
          <div className="form-grid">
            <label>
              <span>Name</span>
              <input
                value={form.name}
                onChange={(event) =>
                  setForm((value) => ({ ...value, name: event.target.value }))
                }
                aria-invalid={Boolean(fieldErrors.name?.length)}
              />
              {fieldErrors.name?.map((message) => (
                <small className="field-error" role="alert" key={message}>
                  {message}
                </small>
              ))}
            </label>
            <label>
              <span>Type</span>
              <select
                value={form.type}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    type: event.target.value as TaxRateForm["type"],
                  }))
                }
              >
                <option value="gst">GST</option>
                <option value="cess">Cess</option>
                <option value="tds">TDS</option>
                <option value="tcs">TCS</option>
              </select>
            </label>
            <label>
              <span>Rate (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.rate}
                onChange={(event) =>
                  setForm((value) => ({ ...value, rate: event.target.value }))
                }
                aria-invalid={Boolean(fieldErrors.rate?.length)}
              />
              {fieldErrors.rate?.map((message) => (
                <small className="field-error" role="alert" key={message}>
                  {message}
                </small>
              ))}
            </label>
            <label>
              <span>Effective from</span>
              <input
                type="date"
                value={form.effective_from}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    effective_from: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              <span>Effective to</span>
              <input
                type="date"
                value={form.effective_to}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    effective_to: event.target.value,
                  }))
                }
              />
            </label>
          </div>
          {fieldErrors.form?.map((message) => (
            <p className="field-error" role="alert" key={message}>
              {message}
            </p>
          ))}
          <div className="form-actions">
            <button type="submit" className="primary-button">
              Save
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={cancelForm}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {!manage && <p className="notice-box">Read-only</p>}
      <div
        className="filter-bar tax-rate-filter-bar"
        aria-label="Tax rate filters"
      >
        <label>
          <span>Type</span>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
          >
            <option value="all">All types</option>
            <option value="gst">GST</option>
            <option value="cess">Cess</option>
            <option value="tds">TDS</option>
            <option value="tcs">TCS</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>
      <div className="panel masters-table-panel">
        {loading ? (
          <p className="empty-state">Loading tax rates…</p>
        ) : filteredRows.length === 0 ? (
          <div className="empty-state">
            <h2>No tax rates found</h2>
            <p>
              Tax rates are used to calculate GST, cess, TDS, or TCS on
              transactions.
            </p>
          </div>
        ) : (
          <div className="party-table-card">
            <div className="table-scroll">
              <table className="masters-table party-masters-table tax-rates-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Rate</th>
                    <th>Effective from</th>
                    <th>Effective to</th>
                    <th>Status</th>
                    {manage && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>
                        <span
                          className={`master-type-chip tax-type-${row.type}`}
                        >
                          {row.type.toUpperCase()}
                        </span>
                      </td>
                      <td className="tax-rate-value">{row.rate}%</td>
                      <td>
                        {row.effective_from
                          ? formatTaxDate(row.effective_from)
                          : "—"}
                      </td>
                      <td>
                        {row.effective_to
                          ? formatTaxDate(row.effective_to)
                          : "—"}
                      </td>
                      <td>
                        <span
                          className={`master-status ${row.is_active ? "is-active" : "is-archived"}`}
                        >
                          <span aria-hidden="true">
                            {row.is_active ? "✓" : "—"}
                          </span>
                          {statusLabel(row.is_active)}
                        </span>
                      </td>
                      {manage && (
                        <td>
                          <div className="row-actions party-row-actions">
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => startEdit(row)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className={`tax-row-ghost ${row.is_active ? "is-archive" : "is-restore"}`}
                              onClick={() => setConfirmRow(row)}
                            >
                              {row.is_active ? "Archive" : "Restore"}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      {confirmRow ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tax-rate-confirm-title"
          >
            <h2 id="tax-rate-confirm-title">
              {confirmRow.is_active
                ? "Archive this tax rate?"
                : "Restore this tax rate?"}
            </h2>
            <p>
              {confirmRow.is_active
                ? "Archiving makes this tax rate inactive. Existing transactions are not changed."
                : "Restoring makes this tax rate active for future use."}
            </p>
            <div className="system-dialog-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirmRow(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={
                  confirmRow.is_active ? "danger-button" : "primary-button"
                }
                onClick={() => {
                  const row = confirmRow;
                  setConfirmRow(null);
                  void toggleArchive(row);
                }}
              >
                {confirmRow.is_active ? "Archive tax rate" : "Restore tax rate"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
