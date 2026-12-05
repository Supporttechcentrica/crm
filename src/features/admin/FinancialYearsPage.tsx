import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { can, type Permission } from "../../shared/permissions";
import {
  getFinancialYearsDataSource,
  type FinancialYear,
} from "./financialYearsDataSource";
import "../masters/masters.css";
import "./financialYears.css";
import { MockModeBanner } from "../masters/MockModeBanner";

type Props = { permissions: Permission[]; companyId: string };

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

function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  )
    return value;
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function FinancialYearsPage({ permissions, companyId }: Props) {
  const canView = can("financial_year.view", permissions);
  const canManage = can("financial_year.manage", permissions);
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([companyId, reload]);
  const [loadResult, setLoadResult] = useState<{
    key: string;
    years?: FinancialYear[];
    error?: string;
  } | null>(null);
  const currentLoad = loadResult?.key === requestKey ? loadResult : null;
  const years = currentLoad?.years ?? [];
  const loading = canView && currentLoad === null;
  const loadError = currentLoad?.error ?? "";
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [isCurrent, setIsCurrent] = useState(false);
  const [legalEntityId, setLegalEntityId] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!canView || !companyId) return undefined;
    const controller = new AbortController();
    void getFinancialYearsDataSource()
      .then((source) => source.list(companyId, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted)
          setLoadResult({ key: requestKey, years: result });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setLoadResult({ key: requestKey, error: errorText(caught) });
      });
    return () => controller.abort();
  }, [canView, companyId, reload, requestKey]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMutationError("");
    setErrors({});
    setNotice("");

    if (endDate < startDate) {
      setErrors({ end_date: "End date must be on or after the start date." });
      return;
    }

    const input = {
      name: name.trim(),
      start_date: startDate,
      end_date: endDate,
      status,
      is_current: isCurrent,
      ...(legalEntityId.trim()
        ? { legal_entity_id: legalEntityId.trim() }
        : {}),
    };

    setBusy(true);
    try {
      const source = await getFinancialYearsDataSource();
      const created = await source.create(companyId, input);
      setNotice(`Financial year ${created.name} created.`);
      setName("");
      setStartDate("");
      setEndDate("");
      setStatus("open");
      setIsCurrent(false);
      setLegalEntityId("");
      if (canView) setReload((value) => value + 1);
    } catch (caught: unknown) {
      setMutationError(errorText(caught));
      setErrors(fieldErrors(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="masters-page financial-years-page">
      <MockModeBanner />
      <div className="financial-years-header">
        <div className="financial-years-intro">
          <span className="financial-years-eyebrow">Accounting period</span>
          <h1>Financial years</h1>
          <p>Set up reporting periods and keep your books aligned.</p>
        </div>
        <div className="financial-years-count" aria-live="polite">
          <span>Periods on record</span>
          <strong>
            {loading
              ? "Loading years…"
              : `${years.length} ${years.length === 1 ? "financial year" : "financial years"}`}
          </strong>
        </div>
      </div>

      {canManage ? (
        <form
          className="panel master-form financial-year-form"
          onSubmit={handleSubmit}
        >
          <header className="financial-year-form-header">
            <div>
              <span>New period</span>
              <h2>Create financial year</h2>
            </div>
            <p>Set the reporting dates and mark the active year.</p>
          </header>
          <div className="form-grid">
            <label>
              <span>Name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                aria-invalid={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? "financial-year-name-error" : undefined
                }
              />
              {errors.name ? (
                <small className="field-error" id="financial-year-name-error">
                  {errors.name}
                </small>
              ) : null}
            </label>
            <label>
              <span>Start date</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                required
                aria-invalid={Boolean(errors.start_date)}
                aria-describedby={
                  errors.start_date ? "financial-year-start-error" : undefined
                }
              />
              {errors.start_date ? (
                <small className="field-error" id="financial-year-start-error">
                  {errors.start_date}
                </small>
              ) : null}
            </label>
            <label>
              <span>End date</span>
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                required
                min={startDate || undefined}
                aria-invalid={Boolean(errors.end_date)}
                aria-describedby={
                  errors.end_date ? "financial-year-end-error" : undefined
                }
              />
              {errors.end_date ? (
                <small className="field-error" id="financial-year-end-error">
                  {errors.end_date}
                </small>
              ) : null}
            </label>
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as "open" | "closed")
                }
              >
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            </label>
            <label>
              <span>Legal entity ID (optional)</span>
              <input
                value={legalEntityId}
                onChange={(event) => setLegalEntityId(event.target.value)}
                aria-invalid={Boolean(errors.legal_entity_id)}
                aria-describedby={
                  errors.legal_entity_id
                    ? "financial-year-entity-error"
                    : undefined
                }
              />
              {errors.legal_entity_id ? (
                <small className="field-error" id="financial-year-entity-error">
                  {errors.legal_entity_id}
                </small>
              ) : null}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={isCurrent}
                onChange={(event) => setIsCurrent(event.target.checked)}
              />
              <span>Set as current financial year</span>
            </label>
          </div>
          {mutationError ? (
            <p className="notice-box" role="alert">
              Financial year could not be created: {mutationError}
            </p>
          ) : null}
          {notice ? (
            <p className="notice-box" role="status">
              {notice}
            </p>
          ) : null}
          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Creating…" : "Create financial year"}
            </button>
          </div>
        </form>
      ) : (
        <p className="notice-box" role="status">
          You can view financial years, but need the financial_year.manage
          permission to create one.
        </p>
      )}

      {canView ? (
        <section aria-labelledby="financial-years-list-heading">
          <header className="financial-years-list-header">
            <div>
              <span>Period register</span>
              <h2 id="financial-years-list-heading">
                Existing financial years
              </h2>
            </div>
          </header>
          {loading ? <p role="status">Loading financial years…</p> : null}
          {!loading && loadError ? (
            <div className="notice-box" role="alert">
              <p>Financial years could not be loaded: {loadError}</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setReload((value) => value + 1)}
              >
                Retry
              </button>
            </div>
          ) : null}
          {!loading && !loadError && years.length === 0 ? (
            <div className="empty-state financial-years-empty-state">
              <p>No financial years have been created.</p>
              <p>Documents need an open financial year.</p>
            </div>
          ) : null}
          {!loading && !loadError && years.length > 0 ? (
            <div className="panel masters-table-panel financial-years-table-card">
              <div className="table-scroll">
                <table className="masters-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Start date</th>
                      <th>End date</th>
                      <th>Status</th>
                      <th>Current</th>
                    </tr>
                  </thead>
                  <tbody>
                    {years.map((year) => (
                      <tr
                        key={year.id}
                        className={year.is_current ? "is-current" : undefined}
                      >
                        <td>{year.name}</td>
                        <td>{formatDateOnly(year.start_date)}</td>
                        <td>{formatDateOnly(year.end_date)}</td>
                        <td>
                          <span
                            className={`master-status ${year.status === "open" ? "is-active" : "is-archived"}`}
                          >
                            <span aria-hidden="true">
                              {year.status === "open" ? "●" : "■"}
                            </span>
                            {year.status === "open" ? "Open" : "Closed"}
                          </span>
                        </td>
                        <td>
                          {year.is_current ? (
                            <span className="financial-year-current-chip">
                              Current
                            </span>
                          ) : (
                            <span className="financial-year-not-current">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
