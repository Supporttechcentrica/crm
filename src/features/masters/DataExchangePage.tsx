import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Link } from "react-router-dom";
import { MockModeBanner } from "./MockModeBanner";
import { getDataExchangeDataSource } from "./dataExchangeDataSource";
import type {
  DataExchangeDataSource,
  DataExchangeImportResult,
} from "./dataExchangeDataSource";
import {
  createErrorReportCsv,
  createExportFileName,
  generateCsvTemplate,
  maskPreviewRows,
  parseCsvContent,
  parseImportErrors,
  validateImportFile,
} from "./dataExchangeLogic";
import type {
  ExchangeFormat,
  ExchangeKind,
  ParsedCsv,
} from "./dataExchangeLogic";
import { getReferenceDataSource } from "./referenceDataSource";
import type {
  HsnSacCode,
  ReferencePage,
  ReferencePageParams,
  ReferenceUnit,
  TaxRate,
} from "./referenceDataSource";
import { ApiError } from "../../shared/api/httpClient";
import { can } from "../../shared/permissions";
import type { Permission } from "../../shared/permissions";
import "./masters.css";

type Props = {
  permissions: Permission[];
  companyId: string;
  companyName: string;
};

type References = {
  units: ReferenceUnit[];
  codes: HsnSacCode[];
  rates: TaxRate[];
};

async function loadAll<T>(
  load: (
    params: ReferencePageParams,
    signal: AbortSignal,
  ) => Promise<ReferencePage<T>>,
  signal: AbortSignal,
): Promise<T[]> {
  const firstPage = await load({ page: 1, per_page: 100 }, signal);
  const records = [...firstPage.data];
  for (let page = 2; page <= firstPage.last_page; page += 1) {
    const nextPage = await load({ page, per_page: 100 }, signal);
    records.push(...nextPage.data);
  }
  return records;
}

function messageForError(error: unknown, operation: "export" | "import") {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return error.message || `You do not have permission to ${operation}.`;
    }
    if (error.status === 413) {
      return "The server rejected the selected file because it is too large (413).";
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return `The ${operation} request failed.`;
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("The selected CSV file could not be read."));
    };
    reader.onerror = () =>
      reject(
        reader.error ?? new Error("The selected CSV file could not be read."),
      );
    reader.readAsText(file);
  });
}

function useDataExchange(companyId: string, includeReferences: boolean) {
  const [sourceState, setSourceState] = useState<{
    companyId: string;
    source: DataExchangeDataSource | null;
    loading: boolean;
    error: string;
  }>({ companyId: "", source: null, loading: false, error: "" });
  const [referenceState, setReferenceState] = useState<{
    companyId: string;
    enabled: boolean;
    references: References | null;
    loading: boolean;
    error: string;
  }>({
    companyId: "",
    enabled: false,
    references: null,
    loading: false,
    error: "",
  });
  const activeRequests = useRef(new Set<AbortController>());
  const sourceMatchesCompany = sourceState.companyId === companyId;
  const referencesMatchSelection =
    referenceState.companyId === companyId &&
    referenceState.enabled === includeReferences;
  const source = sourceMatchesCompany ? sourceState.source : null;
  const sourceLoading =
    Boolean(companyId) && (!sourceMatchesCompany || sourceState.loading);
  const sourceError = !companyId
    ? "Select an active company before using data exchange."
    : sourceMatchesCompany
      ? sourceState.error
      : "";
  const references = referencesMatchSelection
    ? referenceState.references
    : null;
  const referencesLoading =
    includeReferences && (!referencesMatchSelection || referenceState.loading);
  const referencesError = referencesMatchSelection ? referenceState.error : "";

  useEffect(() => {
    let active = true;
    const requests = activeRequests.current;
    if (companyId) {
      void getDataExchangeDataSource()
        .then((nextSource) => {
          if (active) {
            setSourceState({
              companyId,
              source: nextSource,
              loading: false,
              error: "",
            });
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setSourceState({
              companyId,
              source: null,
              loading: false,
              error: messageForError(error, "import"),
            });
          }
        });
    }

    return () => {
      active = false;
      requests.forEach((controller) => controller.abort());
      requests.clear();
    };
  }, [companyId]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (companyId && includeReferences) {
      void getReferenceDataSource()
        .then(async (referenceSource) => {
          const [units, codes, rates] = await Promise.all([
            loadAll<ReferenceUnit>(
              (params, signal) =>
                referenceSource.listUnits(companyId, params, signal),
              controller.signal,
            ),
            loadAll<HsnSacCode>(
              (params, signal) =>
                referenceSource.listHsnSacCodes(companyId, params, signal),
              controller.signal,
            ),
            loadAll<TaxRate>(
              (params, signal) =>
                referenceSource.listTaxRates(companyId, params, signal),
              controller.signal,
            ),
          ]);
          if (active) {
            setReferenceState({
              companyId,
              enabled: true,
              references: { units, codes, rates },
              loading: false,
              error: "",
            });
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setReferenceState({
              companyId,
              enabled: true,
              references: null,
              loading: false,
              error: messageForError(error, "import"),
            });
          }
        });
    }

    return () => {
      active = false;
      controller.abort();
    };
  }, [companyId, includeReferences]);

  const exportFile = useCallback(
    async (kind: ExchangeKind, format: ExchangeFormat): Promise<Blob> => {
      if (!companyId) throw new Error("Select an active company first.");
      if (!source) {
        throw new Error(sourceError || "Data exchange is still loading.");
      }
      const controller = new AbortController();
      activeRequests.current.add(controller);
      try {
        return await source.exportFile(
          companyId,
          kind,
          format,
          controller.signal,
        );
      } finally {
        activeRequests.current.delete(controller);
      }
    },
    [companyId, source, sourceError],
  );

  const importFile = useCallback(
    async (
      kind: ExchangeKind,
      file: File,
    ): Promise<DataExchangeImportResult | null> => {
      if (!companyId) throw new Error("Select an active company first.");
      if (!source) {
        throw new Error(sourceError || "Data exchange is still loading.");
      }
      const controller = new AbortController();
      activeRequests.current.add(controller);
      try {
        return await source.importFile(
          companyId,
          kind,
          file,
          controller.signal,
        );
      } finally {
        activeRequests.current.delete(controller);
      }
    },
    [companyId, source, sourceError],
  );

  return {
    exportFile,
    importFile,
    sourceLoading,
    sourceError,
    references,
    referencesLoading,
    referencesError,
  };
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function saveText(text: string, fileName: string, type: string) {
  saveBlob(new Blob([text], { type }), fileName);
}

function ExportControls({
  kind,
  companyName,
  disabled,
  exportFile,
}: {
  kind: ExchangeKind;
  companyName: string;
  disabled: boolean;
  exportFile: (kind: ExchangeKind, format: ExchangeFormat) => Promise<Blob>;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    if (retrySeconds <= 0) return undefined;
    const timer = window.setInterval(
      () => setRetrySeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [retrySeconds]);

  const download = async (format: ExchangeFormat) => {
    if (busyRef.current || retrySeconds > 0 || disabled) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const blob = await exportFile(kind, format);
      const fileName = createExportFileName(kind, companyName, format);
      saveBlob(blob, fileName);
      setStatus(`Downloaded ${fileName}.`);
    } catch (caught) {
      setError(messageForError(caught, "export"));
      if (caught instanceof ApiError && caught.status === 429) {
        setRetrySeconds(caught.retryAfterSeconds ?? 1);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="exchange-section" aria-label={`${kind} export`}>
      <h3>Export</h3>
      <div className="exchange-actions">
        <button
          type="button"
          disabled={disabled || busy || retrySeconds > 0}
          onClick={() => void download("csv")}
        >
          Export CSV
        </button>
        <button
          type="button"
          disabled={disabled || busy || retrySeconds > 0}
          onClick={() => void download("xlsx")}
        >
          Export XLSX
        </button>
      </div>
      {busy && <p role="status">Preparing download…</p>}
      {retrySeconds > 0 && (
        <p role="status">
          Try exporting again in {retrySeconds}{" "}
          {retrySeconds === 1 ? "second" : "seconds"}.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
    </section>
  );
}

function ImportControls({
  kind,
  disabled,
  importFile,
}: {
  kind: ExchangeKind;
  disabled: boolean;
  importFile: (
    kind: ExchangeKind,
    file: File,
  ) => Promise<DataExchangeImportResult | null>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [inputError, setInputError] = useState("");
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<ReturnType<
    typeof parseImportErrors
  > | null>(null);
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const validationSequence = useRef(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (retrySeconds <= 0) return undefined;
    const timer = window.setInterval(
      () => setRetrySeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [retrySeconds]);

  const selectFile = async (nextFile: File) => {
    const sequence = ++validationSequence.current;
    setInputError("");
    setError("");
    setValidationErrors(null);
    setSuccess("");
    setFile(null);
    setParsed(null);
    try {
      const format = validateImportFile(nextFile.name, nextFile.size);
      const nextParsed =
        format === "csv"
          ? parseCsvContent(await readFileAsText(nextFile), kind)
          : null;
      if (sequence !== validationSequence.current) return;
      setFile(nextFile);
      setParsed(nextParsed);
    } catch (caught) {
      if (sequence !== validationSequence.current) return;
      setInputError(
        caught instanceof Error
          ? caught.message
          : "The selected file could not be read.",
      );
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.currentTarget.files?.[0];
    if (nextFile) void selectFile(nextFile);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const nextFile = event.dataTransfer.files[0];
    if (nextFile) void selectFile(nextFile);
  };

  const handleUpload = async () => {
    if (disabled || !file || busyRef.current || retrySeconds > 0) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    setValidationErrors(null);
    setSuccess("");
    try {
      const result = await importFile(kind, file);
      const responseMessage =
        result && typeof result.message === "string" && result.message.trim()
          ? result.message
          : "Import completed";
      const counts =
        result &&
        Object.entries(result).filter(
          ([key, value]) =>
            typeof value === "number" &&
            /^(created|imported|processed|total|count)(_count)?$/i.test(key),
        );
      setSuccess(
        counts && counts.length > 0
          ? `${responseMessage} (${counts.map(([key, value]) => `${key}: ${value}`).join(", ")})`
          : responseMessage,
      );
      setFile(null);
      setParsed(null);
      if (fileInput.current) fileInput.current.value = "";
      setConfirmOpen(false);
    } catch (caught) {
      setConfirmOpen(false);
      if (caught instanceof ApiError && caught.status === 422) {
        setValidationErrors(
          parseImportErrors({
            message: caught.message,
            errors: caught.errors,
          }),
        );
      } else {
        setError(messageForError(caught, "import"));
      }
      if (caught instanceof ApiError && caught.status === 429) {
        setRetrySeconds(caught.retryAfterSeconds ?? 1);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const downloadTemplate = () =>
    saveText(
      generateCsvTemplate(kind),
      `${kind}-template.csv`,
      "text/csv;charset=utf-8",
    );

  const downloadErrorReport = () => {
    if (!validationErrors) return;
    saveText(
      createErrorReportCsv(validationErrors.rows),
      `${kind}-import-errors.csv`,
      "text/csv;charset=utf-8",
    );
  };

  const maskedRows =
    parsed === null ? [] : maskPreviewRows(parsed.headers, parsed.rows);

  return (
    <section className="exchange-section" aria-label={`${kind} import`}>
      <h3>Import</h3>
      <div className="exchange-actions">
        <button type="button" onClick={downloadTemplate} disabled={disabled}>
          Download template
        </button>
      </div>
      <div
        className="exchange-drop-zone"
        role="group"
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
        aria-label={`Choose or drop a ${kind} file`}
      >
        <label>
          <span>Choose a .csv or .xlsx file</span>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.xlsx"
            onChange={onFileChange}
            disabled={disabled || busy}
          />
        </label>
        <p>or drag and drop the file here (maximum 2 MB)</p>
      </div>
      {file && (
        <div className="exchange-file-summary">
          <strong>{file.name}</strong>
          <span>{formatFileSize(file.size)}</span>
          {parsed && (
            <span>
              {parsed.rows.length} data{" "}
              {parsed.rows.length === 1 ? "row" : "rows"}
            </span>
          )}
        </div>
      )}
      {parsed && (
        <div className="table-scroll exchange-preview">
          <table>
            <caption>
              Read-only preview, first five rows; email and phone are masked
            </caption>
            <thead>
              <tr>
                {parsed.headers.map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {maskedRows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {parsed.headers.map((_header, columnIndex) => (
                    <td key={columnIndex}>{row[columnIndex] ?? ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {inputError && <p role="alert">{inputError}</p>}
      {error && <p role="alert">{error}</p>}
      {validationErrors && (
        <div className="exchange-validation-errors">
          <p role="alert">{validationErrors.message}</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Field</th>
                  <th scope="col">Message</th>
                </tr>
              </thead>
              <tbody>
                {validationErrors.rows.map((row, index) => (
                  <tr key={`${row.field}-${index}`}>
                    <td>{row.row}</td>
                    <td>{row.field}</td>
                    <td>{row.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={downloadErrorReport}>
            Download error report (CSV)
          </button>
        </div>
      )}
      {retrySeconds > 0 && (
        <p role="status">
          Try importing again in {retrySeconds}{" "}
          {retrySeconds === 1 ? "second" : "seconds"}.
        </p>
      )}
      {success && (
        <p role="status">
          {success} —{" "}
          <Link to={kind === "parties" ? "/masters/parties" : "/masters/items"}>
            view records
          </Link>
        </p>
      )}
      {file && !disabled && !success && (
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={disabled || busy || retrySeconds > 0}
        >
          Review and upload
        </button>
      )}
      {busy && <p role="status">Uploading file…</p>}
      {confirmOpen && (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${kind}-confirm-title`}
          >
            <h4 id={`${kind}-confirm-title`}>Confirm import</h4>
            <p>
              This creates new records only. Existing records are not updated or
              merged. If any row is invalid, nothing is imported.
            </p>
            <div className="exchange-actions">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleUpload()}
                disabled={disabled || busy || retrySeconds > 0}
              >
                Confirm and upload
              </button>
            </div>
          </section>
        </div>
      )}
      <p className="field-hint">
        No partial import happens: if any row is invalid, nothing is imported.
      </p>
    </section>
  );
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function ReferenceIdsPanel({
  allowed,
  loading,
  error,
  references,
}: {
  allowed: boolean;
  loading: boolean;
  error: string;
  references: References | null;
}) {
  return (
    <aside
      className="exchange-reference-panel"
      aria-labelledby="exchange-reference-title"
    >
      <h3 id="exchange-reference-title">Reference IDs</h3>
      {!allowed ? (
        <p>Reference IDs are available to users with master.view permission.</p>
      ) : loading ? (
        <p role="status">Loading reference IDs…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <ReferenceList
            title="Units"
            items={(references?.units ?? []).map(
              (unit) => `${unit.name} — ID ${unit.id}`,
            )}
          />
          <ReferenceList
            title="HSN/SAC codes"
            items={(references?.codes ?? []).map(
              (code) => `${code.code} — ID ${code.id}`,
            )}
          />
          <ReferenceList
            title="Tax rates"
            items={(references?.rates ?? []).map(
              (rate) => `${rate.name} (${rate.rate}%) — ID ${rate.id}`,
            )}
          />
        </>
      )}
    </aside>
  );
}

function ReferenceList({ title, items }: { title: string; items: string[] }) {
  return (
    <section>
      <h4>{title}</h4>
      {items.length > 0 ? (
        <ul>
          {items.map((item, index) => (
            <li key={`${title}-${index}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p>No reference records available.</p>
      )}
    </section>
  );
}

export default function DataExchangePage({
  permissions,
  companyId,
  companyName,
}: Props) {
  const canExport = can("data_exchange.view", permissions);
  const canImport = can("data_exchange.manage", permissions);
  const canViewReferences = can("master.view", permissions);
  const exchange = useDataExchange(companyId, canViewReferences);

  return (
    <section className="masters-page data-exchange-page">
      <header className="page-heading">
        <h1>Data exchange</h1>
        <p>Export and import company parties and items.</p>
      </header>
      <MockModeBanner />
      {!canExport && !canImport && (
        <p className="notice-box" role="status">
          This page is read-only. You do not have data exchange permissions.
        </p>
      )}
      {exchange.sourceError && <p role="alert">{exchange.sourceError}</p>}
      <div className="exchange-grid">
        {(["parties", "products"] as const).map((kind) => (
          <article className="panel exchange-card" key={kind}>
            <h2>{kind === "parties" ? "Parties" : "Items"}</h2>
            {canExport ? (
              <ExportControls
                kind={kind}
                companyName={companyName}
                disabled={
                  exchange.sourceLoading || Boolean(exchange.sourceError)
                }
                exportFile={exchange.exportFile}
              />
            ) : (
              <p className="field-hint">
                Export is unavailable without data_exchange.view permission.
              </p>
            )}
            {canImport ? (
              <ImportControls
                kind={kind}
                disabled={
                  exchange.sourceLoading || Boolean(exchange.sourceError)
                }
                importFile={exchange.importFile}
              />
            ) : (
              <p className="field-hint">
                Import is unavailable without data_exchange.manage permission.
              </p>
            )}
            {kind === "products" && (
              <ReferenceIdsPanel
                allowed={canViewReferences}
                loading={exchange.referencesLoading}
                error={exchange.referencesError}
                references={exchange.references}
              />
            )}
          </article>
        ))}
      </div>
      <p className="notice-box">
        Downloaded files are saved on this computer. Handle them according to
        company policy.
      </p>
    </section>
  );
}
