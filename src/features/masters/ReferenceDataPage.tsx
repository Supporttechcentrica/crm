import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
import {
  hsnSacInputSchema,
  taxRateInputSchema,
  unitInputSchema,
} from "../../shared/api/masterSchemas.mjs";
import { can, type Permission } from "../../shared/permissions";
import {
  getReferenceDataSource,
  type HsnSacCode,
  type HsnSacInput,
  type ReferenceDataSource,
  type ReferencePageParams,
  type ReferenceUnit,
  type TaxRate,
  type TaxRateInput,
  type UnitInput,
} from "./referenceDataSource";
import { MockModeBanner } from "./MockModeBanner";
import "./masters.css";

type Props = { permissions: Permission[]; companyId: string };
type Tab = "units" | "codes" | "rates";
type RecordRow = ReferenceUnit | HsnSacCode | TaxRate;
type FormValues = Record<string, string>;

const pageParams: ReferencePageParams = { page: 1, per_page: 100 };
const emptyValues: Record<Tab, FormValues> = {
  units: { code: "", name: "", symbol: "" },
  codes: { code: "", type: "hsn", description: "" },
  rates: {
    name: "",
    type: "gst",
    rate: "",
    effective_from: "",
    effective_to: "",
  },
};

function formValues(tab: Tab, row?: RecordRow): FormValues {
  if (!row) return { ...emptyValues[tab] };
  if (tab === "units") {
    const unit = row as ReferenceUnit;
    return { code: unit.code, name: unit.name, symbol: unit.symbol ?? "" };
  }
  if (tab === "codes") {
    const code = row as HsnSacCode;
    return {
      code: code.code,
      type: code.type,
      description: code.description ?? "",
    };
  }
  const rate = row as TaxRate;
  return {
    name: rate.name,
    type: rate.type,
    rate: rate.rate,
    effective_from: rate.effective_from ?? "",
    effective_to: rate.effective_to ?? "",
  };
}

function recordId(row: RecordRow): string {
  return row.id;
}

function isActive(row: RecordRow): boolean {
  return row.is_active !== false;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(
    Object.entries(error.errors).map(([key, messages]) => [
      key,
      messages[0] ?? "The value is invalid.",
    ]),
  );
}

async function loadRows(
  source: ReferenceDataSource,
  companyId: string,
  tab: Tab,
  signal: AbortSignal,
) {
  if (tab === "units") return source.listUnits(companyId, pageParams, signal);
  if (tab === "codes")
    return source.listHsnSacCodes(companyId, pageParams, signal);
  return source.listTaxRates(companyId, pageParams, signal);
}

function buildInput(tab: Tab, values: FormValues) {
  if (tab === "units") {
    return unitInputSchema.safeParse({
      code: values.code,
      name: values.name,
      symbol: values.symbol || null,
    });
  }
  if (tab === "codes") {
    return hsnSacInputSchema.safeParse({
      code: values.code,
      type: values.type,
      description: values.description || null,
    });
  }
  return taxRateInputSchema.safeParse({
    name: values.name,
    type: values.type,
    rate: values.rate,
    effective_from: values.effective_from || null,
    effective_to: values.effective_to || null,
  });
}

async function saveRow(
  source: ReferenceDataSource,
  companyId: string,
  tab: Tab,
  id: string | null,
  input: UnitInput | HsnSacInput | TaxRateInput,
) {
  if (tab === "units") {
    return id
      ? source.updateUnit(companyId, id, input as UnitInput)
      : source.createUnit(companyId, input as UnitInput);
  }
  if (tab === "codes") {
    return id
      ? source.updateHsnSacCode(companyId, id, input as HsnSacInput)
      : source.createHsnSacCode(companyId, input as HsnSacInput);
  }
  return id
    ? source.updateTaxRate(companyId, id, input as TaxRateInput)
    : source.createTaxRate(companyId, input as TaxRateInput);
}

async function setArchived(
  source: ReferenceDataSource,
  companyId: string,
  tab: Tab,
  row: RecordRow,
) {
  if (tab === "units") {
    return isActive(row)
      ? source.archiveUnit(companyId, recordId(row))
      : source.restoreUnit(companyId, recordId(row));
  }
  if (tab === "codes") {
    return isActive(row)
      ? source.archiveHsnSacCode(companyId, recordId(row))
      : source.restoreHsnSacCode(companyId, recordId(row));
  }
  return isActive(row)
    ? source.archiveTaxRate(companyId, recordId(row))
    : source.restoreTaxRate(companyId, recordId(row));
}

export function ReferenceDataPage({ permissions, companyId }: Props) {
  const manage = can("master.manage", permissions);
  const [tab, setTab] = useState<Tab>("units");
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [sourceRetry, setSourceRetry] = useState(0);
  const [sourceError, setSourceError] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [values, setValues] = useState<FormValues>({ ...emptyValues.units });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [source, setSource] = useState<ReferenceDataSource | null>(null);
  const [errorKey, setErrorKey] = useState("");
  const contextKey = `${companyId}:${tab}`;

  useEffect(() => {
    let active = true;
    void getReferenceDataSource()
      .then((result) => {
        if (active) {
          setSource(result);
          setSourceError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setSourceError(errorText(caught));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sourceRetry]);

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    void loadRows(source, companyId, tab, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result.data);
          setLoadedKey(contextKey);
          setErrorKey("");
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(errorText(caught));
          setErrorKey(contextKey);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, contextKey, reload, source, tab]);

  const visibleRows = loadedKey === contextKey ? rows : [];
  const visibleError = sourceError || (errorKey === contextKey ? error : "");
  const isLoading = loading || (!visibleError && loadedKey !== contextKey);

  const openForm = (row?: RecordRow) => {
    setEditing(row ?? null);
    setCreating(!row);
    setValues(formValues(tab, row));
    setErrors({});
    setFormError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!source || !manage || saving) return;
    const parsed = buildInput(tab, values);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            String(issue.path[0] ?? "form"),
            issue.message,
          ]),
        ),
      );
      return;
    }
    setSaving(true);
    setFormError("");
    setErrors({});
    try {
      await saveRow(
        source,
        companyId,
        tab,
        editing ? recordId(editing) : null,
        parsed.data,
      );
      setCreating(false);
      setEditing(null);
      setReload((count) => count + 1);
    } catch (caught: unknown) {
      setFormError(errorText(caught));
      setErrors(fieldErrors(caught));
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (row: RecordRow) => {
    if (!source || !manage) return;
    try {
      await setArchived(source, companyId, tab, row);
      setReload((count) => count + 1);
    } catch (caught: unknown) {
      setError(errorText(caught));
      setErrorKey(contextKey);
    }
  };

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Masters</p>
          <h1 tabIndex={-1}>Reference data</h1>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => openForm()}
          >
            Add{" "}
            {tab === "units"
              ? "unit"
              : tab === "codes"
                ? "HSN/SAC code"
                : "tax rate"}
          </button>
        ) : (
          <span className="master-type-chip">Read-only</span>
        )}
      </header>
      <MockModeBanner />
      <div
        className="detail-tabs"
        role="tablist"
        aria-label="Reference data type"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "units"}
          onClick={() => {
            setTab("units");
            setCreating(false);
            setEditing(null);
          }}
        >
          Units
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "codes"}
          onClick={() => {
            setTab("codes");
            setCreating(false);
            setEditing(null);
          }}
        >
          HSN/SAC codes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "rates"}
          onClick={() => {
            setTab("rates");
            setCreating(false);
            setEditing(null);
          }}
        >
          Tax rates
        </button>
      </div>
      {creating || editing ? (
        <form
          className="panel master-form reference-data-form"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <h2>
            {editing ? "Edit" : "Add"}{" "}
            {tab === "units"
              ? "unit"
              : tab === "codes"
                ? "HSN/SAC code"
                : "tax rate"}
          </h2>
          {formError ? <p role="alert">{formError}</p> : null}
          {tab === "units" ? (
            <div className="form-grid">
              <label>
                Code
                <input
                  value={values.code}
                  onChange={(event) =>
                    setValues({ ...values, code: event.target.value })
                  }
                  aria-invalid={Boolean(errors.code)}
                />
                {errors.code ? <span role="alert">{errors.code}</span> : null}
              </label>
              <label>
                Name
                <input
                  value={values.name}
                  onChange={(event) =>
                    setValues({ ...values, name: event.target.value })
                  }
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? <span role="alert">{errors.name}</span> : null}
              </label>
              <label>
                Symbol
                <input
                  value={values.symbol}
                  onChange={(event) =>
                    setValues({ ...values, symbol: event.target.value })
                  }
                />
              </label>
            </div>
          ) : null}
          {tab === "codes" ? (
            <div className="form-grid">
              <label>
                Type
                <select
                  value={values.type}
                  onChange={(event) =>
                    setValues({ ...values, type: event.target.value })
                  }
                >
                  <option value="hsn">HSN</option>
                  <option value="sac">SAC</option>
                </select>
              </label>
              <label>
                Code
                <input
                  value={values.code}
                  onChange={(event) =>
                    setValues({ ...values, code: event.target.value })
                  }
                  aria-invalid={Boolean(errors.code)}
                />
                {errors.code ? <span role="alert">{errors.code}</span> : null}
              </label>
              <label>
                Description
                <input
                  value={values.description}
                  onChange={(event) =>
                    setValues({ ...values, description: event.target.value })
                  }
                />
              </label>
              <p className="field-hint">
                HSN uses 2, 4, 6, or 8 digits. SAC uses exactly 6 digits.
              </p>
            </div>
          ) : null}
          {tab === "rates" ? (
            <div className="form-grid">
              <label>
                Name
                <input
                  value={values.name}
                  onChange={(event) =>
                    setValues({ ...values, name: event.target.value })
                  }
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? <span role="alert">{errors.name}</span> : null}
              </label>
              <label>
                Type
                <select
                  value={values.type}
                  onChange={(event) =>
                    setValues({ ...values, type: event.target.value })
                  }
                >
                  <option value="gst">GST</option>
                  <option value="cess">Cess</option>
                  <option value="tds">TDS</option>
                  <option value="tcs">TCS</option>
                </select>
              </label>
              <label>
                Rate (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={values.rate}
                  onChange={(event) =>
                    setValues({ ...values, rate: event.target.value })
                  }
                  aria-invalid={Boolean(errors.rate)}
                />
                {errors.rate ? <span role="alert">{errors.rate}</span> : null}
              </label>
              <label>
                Effective from
                <input
                  type="date"
                  value={values.effective_from}
                  onChange={(event) =>
                    setValues({ ...values, effective_from: event.target.value })
                  }
                />
              </label>
              <label>
                Effective to
                <input
                  type="date"
                  value={values.effective_to}
                  onChange={(event) =>
                    setValues({ ...values, effective_to: event.target.value })
                  }
                />
              </label>
            </div>
          ) : null}
          <div className="form-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      ) : null}
      <div className="panel masters-table-panel">
        {isLoading ? (
          <div className="empty-state" role="status">
            Loading reference data…
          </div>
        ) : null}
        {!isLoading && visibleError ? (
          <div className="empty-state" role="alert">
            <h2>Reference data could not be loaded</h2>
            <p>{visibleError}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setLoading(true);
                if (source) setReload((count) => count + 1);
                else setSourceRetry((count) => count + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : null}
        {!isLoading && !visibleError && visibleRows.length === 0 ? (
          <div className="empty-state">
            <h2>No reference data found</h2>
            <p>
              {manage
                ? "Add a record to make it available to your company."
                : "Reference data has not been configured."}
            </p>
          </div>
        ) : null}
        {!isLoading && !visibleError && visibleRows.length > 0 ? (
          <div className="table-scroll">
            <table className="masters-table">
              <thead>
                <tr>
                  {tab === "units" ? (
                    <>
                      <th>Code</th>
                      <th>Name</th>
                      <th>Symbol</th>
                    </>
                  ) : tab === "codes" ? (
                    <>
                      <th>Code</th>
                      <th>Type</th>
                      <th>Description</th>
                    </>
                  ) : (
                    <>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Rate</th>
                      <th>Effective dates</th>
                    </>
                  )}
                  <th>Status</th>
                  {manage ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const unit = tab === "units" ? (row as ReferenceUnit) : null;
                  const code = tab === "codes" ? (row as HsnSacCode) : null;
                  const rate = tab === "rates" ? (row as TaxRate) : null;
                  return (
                    <tr key={recordId(row)}>
                      {unit ? (
                        <>
                          <td className="mono">{unit.code}</td>
                          <td>{unit.name}</td>
                          <td>{unit.symbol ?? "—"}</td>
                        </>
                      ) : null}
                      {code ? (
                        <>
                          <td className="mono">{code.code}</td>
                          <td>{code.type.toUpperCase()}</td>
                          <td>{code.description ?? "—"}</td>
                        </>
                      ) : null}
                      {rate ? (
                        <>
                          <td>{rate.name}</td>
                          <td>{rate.type.toUpperCase()}</td>
                          <td>{rate.rate}%</td>
                          <td>
                            {[rate.effective_from, rate.effective_to]
                              .filter(Boolean)
                              .join(" – ") || "—"}
                          </td>
                        </>
                      ) : null}
                      <td>
                        <span
                          className={`master-status ${isActive(row) ? "is-active" : "is-archived"}`}
                        >
                          {isActive(row) ? "Active" : "Archived"}
                        </span>
                      </td>
                      {manage ? (
                        <td>
                          <button
                            type="button"
                            className="inline-toggle"
                            onClick={() => openForm(row)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="inline-toggle"
                            onClick={() => void toggleArchive(row)}
                          >
                            {isActive(row) ? "Archive" : "Restore"}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
