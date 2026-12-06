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
import {
  getApiErrorMessage,
  serverMessageOf,
} from "../../shared/lib/userMessages";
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
import { ApiError } from "../../shared/api/httpClient";
import { can } from "../../shared/permissions";
import type { Permission } from "../../shared/permissions";
import "./masters.css";

type Props = {
  permissions: Permission[];
  companyId: string;
  companyName: string;
};

function messageForError(error: unknown, operation: "export" | "import") {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return (
        serverMessageOf(error) ?? `You do not have permission to ${operation}.`
      );
    }
    if (error.status === 413) {
      return "The server rejected the selected file because it is too large (413).";
    }
    return getApiErrorMessage(error);
  }
  if (error instanceof Error) return getApiErrorMessage(error);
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

function useDataExchange(companyId: string) {
  const [sourceState, setSourceState] = useState<{
    companyId: string;
    source: DataExchangeDataSource | null;
    loading: boolean;
    error: string;
  }>({ companyId: "", source: null, loading: false, error: "" });
  const activeRequests = useRef(new Set<AbortController>());
  const sourceMatchesCompany = sourceState.companyId === companyId;
  const source = sourceMatchesCompany ? sourceState.source : null;
  const sourceLoading =
    Boolean(companyId) && (!sourceMatchesCompany || sourceState.loading);
  const sourceError = !companyId
    ? "Select an active company before using data exchange."
    : sourceMatchesCompany
      ? sourceState.error
      : "";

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

  const exportFile = useCallback(
    async (kind: ExchangeKind, format: ExchangeFormat): Promise<Blob> => {
      if (!companyId) throw new Error("Select an active company first.");
      if (!source) {
        throw new Error(sourceError || "Import and export is still loading.");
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
        throw new Error(sourceError || "Import and export is still loading.");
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
  companyName,
  disabled,
  exportFile,
}: {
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
      const blob = await exportFile("parties", format);
      const fileName = createExportFileName("parties", companyName, format);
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
    <section className="exchange-section" aria-label="parties export">
      <header className="exchange-section-heading">
        <div>
          <h3>Export</h3>
          <p>Download current company records as CSV or XLSX.</p>
        </div>
      </header>
      <div className="exchange-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={disabled || busy || retrySeconds > 0}
          onClick={() => void download("csv")}
        >
          Export CSV
        </button>
        <button
          type="button"
          className="secondary-button"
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
  disabled,
  importFile,
}: {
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
          ? parseCsvContent(await readFileAsText(nextFile), "parties")
          : null;
      if (sequence !== validationSequence.current) return;
      setFile(nextFile);
      setParsed(nextParsed);
    } catch (caught) {
      if (sequence !== validationSequence.current) return;
      setInputError(
        caught instanceof ApiError
          ? getApiErrorMessage(caught, "The selected file could not be read.")
          : caught instanceof DOMException
            ? "The selected file could not be read."
            : getApiErrorMessage(
                caught,
                "The selected file could not be read.",
              ),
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
      const result = await importFile("parties", file);
      const importedCount = result?.imported_count;
      setSuccess(
        typeof importedCount === "number" && Number.isFinite(importedCount)
          ? `${importedCount} parties imported`
          : "Import completed",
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
            message: getApiErrorMessage(caught),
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
      generateCsvTemplate("parties"),
      "parties-template.csv",
      "text/csv;charset=utf-8",
    );

  const downloadErrorReport = () => {
    if (!validationErrors) return;
    saveText(
      createErrorReportCsv(validationErrors.rows),
      "parties-import-errors.csv",
      "text/csv;charset=utf-8",
    );
  };

  const maskedRows =
    parsed === null ? [] : maskPreviewRows(parsed.headers, parsed.rows);
  const currentStep =
    success || error || validationErrors ? 4 : confirmOpen ? 3 : file ? 2 : 1;
  const stepLabels = ["Choose file", "Review", "Confirm", "Result"];

  return (
    <section className="exchange-section" aria-label="parties import">
      <header className="exchange-section-heading">
        <div>
          <h3>Import</h3>
          <p>Upload a completed template to add records.</p>
        </div>
      </header>
      <ol className="exchange-import-steps" aria-label="Import progress">
        {stepLabels.map((label, index) => {
          const step = index + 1;
          return (
            <li
              key={label}
              className={
                step === currentStep
                  ? "is-current"
                  : step < currentStep
                    ? "is-complete"
                    : ""
              }
              aria-current={step === currentStep ? "step" : undefined}
            >
              <span aria-hidden="true">{step < currentStep ? "✓" : step}</span>
              {label}
            </li>
          );
        })}
      </ol>
      <div className="exchange-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={downloadTemplate}
          disabled={disabled}
        >
          Download template
        </button>
      </div>
      <div
        className="exchange-drop-zone"
        role="button"
        tabIndex={disabled || busy ? -1 : 0}
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInput.current?.click();
          }
        }}
        aria-label="Choose or drop a parties file"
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
        <p>
          or drag and drop the file here. Accepted: CSV or XLSX; maximum 2 MB
          and 500 rows.
        </p>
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
          {validationErrors.rows.some((row) => row.rowOnly) && (
            <p>
              Row numbers match the lines in your file; the header is row 1.
            </p>
          )}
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
          <button
            type="button"
            className="secondary-button"
            onClick={downloadErrorReport}
          >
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
          {success} — <Link to="/masters/customers">view records</Link>
        </p>
      )}
      {file && !disabled && !success && (
        <button
          type="button"
          className="primary-button"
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
            aria-labelledby="parties-confirm-title"
          >
            <h4 id="parties-confirm-title">Confirm import</h4>
            <p>
              This creates new records only. Existing records are not updated or
              merged. If any row is invalid, nothing is imported.
            </p>
            <div className="exchange-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirmOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void handleUpload()}
                disabled={disabled || busy || retrySeconds > 0}
              >
                Confirm and upload
              </button>
            </div>
          </section>
        </div>
      )}
      <p className="field-hint exchange-import-note">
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

export default function DataExchangePage({
  permissions,
  companyId,
  companyName,
}: Props) {
  const canExport = can("data_exchange.view", permissions);
  const canImport = can("data_exchange.manage", permissions);
  const exchange = useDataExchange(companyId);

  return (
    <section className="masters-page data-exchange-page">
      <MockModeBanner />
      {!canExport && !canImport && (
        <p className="notice-box" role="status">
          This page is read-only. You do not have data exchange permissions.
        </p>
      )}
      {exchange.sourceError && (
        <p className="notice-box exchange-source-error" role="alert">
          {exchange.sourceError}
        </p>
      )}
      <div className="exchange-grid">
        <article
          className="panel exchange-card"
          aria-labelledby="parties-exchange-title"
        >
          <header className="exchange-card-header">
            <div>
              <p className="exchange-card-eyebrow">Company records</p>
              <h2 id="parties-exchange-title">Parties</h2>
              <p className="exchange-card-description">
                Customers and vendors, including contact details.
              </p>
            </div>
          </header>
          <div className="exchange-card-content">
            {canExport ? (
              <ExportControls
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
          </div>
        </article>
      </div>
      <p className="notice-box exchange-policy-note">
        Downloaded files are saved on this computer. Handle them according to
        company policy.
      </p>
    </section>
  );
}
