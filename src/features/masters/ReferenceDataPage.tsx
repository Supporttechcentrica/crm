import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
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
  if (error instanceof ApiError) {
    return error.requestId
      ? `${error.message} Request ID: ${error.requestId}`
      : error.message;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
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
    <section className="masters-page">
      {manage && (
        <div className="masters-page-toolbar">
          <button
            type="button"
            className="primary-button"
            onClick={startCreate}
          >
            Add tax rate
          </button>
        </div>
      )}
      <MockModeBanner />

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
      <div className="panel masters-table-panel">
        {loading ? (
          <p className="empty-state">Loading tax rates…</p>
        ) : rows.length === 0 ? (
          <p className="empty-state">No tax rates found</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Rate</th>
                  <th>Effective dates</th>
                  <th>Status</th>
                  {manage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.type.toUpperCase()}</td>
                    <td>{row.rate}%</td>
                    <td>
                      {[row.effective_from, row.effective_to]
                        .filter((value): value is string => Boolean(value))
                        .map(formatTaxDate)
                        .join(" – ") || "—"}
                    </td>
                    <td>{statusLabel(row.is_active)}</td>
                    {manage && (
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => startEdit(row)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => void toggleArchive(row)}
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
        )}
      </div>
    </section>
  );
}
