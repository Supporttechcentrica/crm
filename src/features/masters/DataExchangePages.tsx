import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { can, type Permission } from "../../shared/permissions";
import { hsnSacCodes, taxRates, units } from "./fixtures";
import { apiDownload, ApiError, apiUpload } from "../../shared/api/httpClient";
import "./masters.css";

type Props = { permissions: Permission[] };

const partyHeader = "type,display_name,legal_name,gstin,email,phone,state_code";
const itemHeader =
  "type,name,sku,description,unit_id,hsn_sac_code_id,tax_rate_id,tracking_mode";

function downloadText(
  filename: string,
  content: string,
  type = "text/csv;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function selectedCompanyId() {
  return window.sessionStorage.getItem("finance-crm:company") ?? "";
}

function maskPreview(value: string) {
  if (value.includes("@")) {
    const [local, domain] = value.split("@");
    return `${local.slice(0, 1)}***@${domain ?? "example"}`;
  }
  if (/^\d+$/.test(value)) return `${value.slice(0, 1)}***${value.slice(-2)}`;
  return value;
}

type ImportCardProps = Props & { kind: "parties" | "items"; title: string };

function ImportCard({ permissions, kind, title }: ImportCardProps) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState<string[][]>([]);
  const [errors, setErrors] = useState<
    Array<{ row: string; field: string; message: string }>
  >([]);
  const [rateSeconds, setRateSeconds] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (rateSeconds <= 0) return;
    const timer = window.setInterval(
      () => setRateSeconds((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [rateSeconds]);

  const checkFile = (nextFile: File) => {
    setMessage("");
    setErrors([]);
    setPreview([]);
    const extension = nextFile.name.toLowerCase().split(".").pop();
    if (!extension || !["csv", "xlsx"].includes(extension)) {
      setMessage("Choose a .csv or .xlsx file.");
      return;
    }
    if (nextFile.size === 0) {
      setMessage("The selected file is empty.");
      return;
    }
    if (nextFile.size > 2 * 1024 * 1024) {
      setMessage("The file exceeds the 2 MB limit.");
      return;
    }
    if (extension === "csv") {
      void nextFile.text().then((text) => {
        const rows = text
          .split(/\r?\n/)
          .filter(Boolean)
          .map((row) =>
            row.split(",").map((value) => value.replace(/^"|"$/g, "")),
          );
        const expected = kind === "parties" ? partyHeader : itemHeader;
        if (rows[0]?.join(",") !== expected) {
          setMessage("The CSV header does not match the exact template.");
          setFile(null);
          return;
        }
        if (rows.length - 1 > 500) {
          setMessage("The file exceeds 500 data rows.");
          setFile(null);
          return;
        }
        setFile(nextFile);
        setPreview(rows.slice(1, 6).map((row) => row.map(maskPreview)));
      });
    } else {
      setFile(nextFile);
    }
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0];
    if (nextFile) checkFile(nextFile);
  };

  const upload = async () => {
    if (!file || busy || rateSeconds > 0) return;
    setBusy(true);
    setMessage("");
    setErrors([]);
    const form = new FormData();
    form.append("file", file);
    try {
      await apiUpload(`/api/v1/data-exchange/import/${kind}`, form, {
        scope: "company",
        companyId: selectedCompanyId(),
      });
      setMessage("Import completed.");
      setConfirm(false);
    } catch (error) {
      setConfirm(false);
      if (error instanceof ApiError) {
        if (error.status === 429) setRateSeconds(error.retryAfterSeconds ?? 60);
        if (error.status === 422) {
          const report: Array<{ row: string; field: string; message: string }> =
            [];
          for (const [field, messages] of Object.entries(error.errors)) {
            const rowMatch = field.match(/(?:row|^)(\d+)/i);
            report.push({
              row: rowMatch?.[1] ?? "—",
              field,
              message: messages.join(" "),
            });
          }
          setErrors(report);
        }
        setMessage(
          error.status === 429
            ? "Too many requests. Wait before trying again."
            : error.message,
        );
      } else setMessage("The import could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="panel exchange-card">
      <h2>{title}</h2>
      {can("data_exchange.manage", permissions) ? (
        <>
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              downloadText(
                `${kind}-template.csv`,
                kind === "parties"
                  ? partyHeader +
                      "\ncustomer,Example Customer Pvt Ltd,Example Customer Pvt Ltd,27AAAAA0000A1Z5,person@example.test,9876500000,27"
                  : itemHeader +
                      "\nproduct,Example Desk Lamp,ZZ-SAMPLE-001,Fake sample product,unit-1,code-h1,tax-1,tracked",
              )
            }
          >
            Download template
          </button>
          <div
            className="drop-zone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const dropped = event.dataTransfer.files[0];
              if (dropped) checkFile(dropped);
            }}
          >
            <label>
              <span>
                {file ? file.name : "Choose or drop a CSV or XLSX file"}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx"
                onChange={onFile}
              />
            </label>
            {file ? <small>{(file.size / 1024).toFixed(1)} KB</small> : null}
          </div>
          {preview.length > 0 ? (
            <div className="table-scroll">
              <table className="masters-table">
                <tbody>
                  {preview.map((row, index) => (
                    <tr key={index}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {file ? (
            <button
              type="button"
              className="primary-button"
              disabled={busy || rateSeconds > 0}
              onClick={() => setConfirm(true)}
            >
              {busy ? "Uploading…" : "Review and upload"}
            </button>
          ) : null}
        </>
      ) : (
        <p className="field-hint">Import permission is not available.</p>
      )}
      {message ? (
        <div className="error-box" role={errors.length ? "alert" : "status"}>
          {message}
        </div>
      ) : null}
      {errors.length > 0 ? (
        <div className="table-scroll">
          <table className="masters-table">
            <thead>
              <tr>
                <th>Row</th>
                <th>Field</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {errors.map((entry, index) => (
                <tr key={index}>
                  <td>{entry.row}</td>
                  <td>{entry.field}</td>
                  <td>{entry.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              downloadText(
                `${kind}-import-errors.csv`,
                "Row,Field,Message\n" +
                  errors
                    .map((entry) =>
                      [entry.row, entry.field, entry.message].join(","),
                    )
                    .join("\n"),
              )
            }
          >
            Download error report (CSV)
          </button>
        </div>
      ) : null}
      {kind === "items" ? (
        <aside className="reference-panel">
          <strong>Reference IDs</strong>
          <p>
            Units: {units.map((unit) => `${unit.name}=${unit.id}`).join(", ")}
          </p>
          <p>
            HSN/SAC:{" "}
            {hsnSacCodes.map((code) => `${code.code}=${code.id}`).join(", ")}
          </p>
          <p>
            Tax rates:{" "}
            {taxRates.map((rate) => `${rate.name}=${rate.id}`).join(", ")}
          </p>
        </aside>
      ) : null}
      {confirm ? (
        <div className="system-dialog-backdrop">
          <section
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-confirm"
          >
            <h2 id="import-confirm">Confirm import</h2>
            <p>
              This creates new records only. Existing records are not updated or
              merged. If any row is invalid, nothing is imported.
            </p>
            <div className="system-dialog-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void upload()}
              >
                {busy ? "Uploading…" : "Upload file"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </article>
  );
}

export function DataExchangePage({ permissions }: Props) {
  const canExport = can("data_exchange.view", permissions);
  const exportFile = (kind: "parties" | "products", format: "csv" | "xlsx") => {
    void apiDownload(`/api/v1/data-exchange/export/${kind}.${format}`, {
      scope: "company",
      companyId: selectedCompanyId(),
    })
      .then((blob) => {
        downloadBlob(`${kind}-sample-company.${format}`, blob);
      })
      .catch(() => undefined);
  };
  return (
    <section className="masters-page">
      <header className="page-header">
        <p className="eyebrow">Masters</p>
        <h1 tabIndex={-1}>Data exchange</h1>
      </header>
      <div className="exchange-grid">
        <article className="panel exchange-card">
          <h2>Parties</h2>
          {canExport ? (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={() => exportFile("parties", "csv")}
              >
                Export CSV
              </button>{" "}
              <button
                type="button"
                className="secondary-button"
                onClick={() => exportFile("parties", "xlsx")}
              >
                Export XLSX
              </button>
            </>
          ) : (
            <p className="field-hint">Export permission is not available.</p>
          )}
          <ImportCard
            permissions={permissions}
            kind="parties"
            title="Import parties"
          />
        </article>
        <article className="panel exchange-card">
          <h2>Items</h2>
          {canExport ? (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={() => exportFile("products", "csv")}
              >
                Export CSV
              </button>{" "}
              <button
                type="button"
                className="secondary-button"
                onClick={() => exportFile("products", "xlsx")}
              >
                Export XLSX
              </button>
            </>
          ) : (
            <p className="field-hint">Export permission is not available.</p>
          )}
          <ImportCard
            permissions={permissions}
            kind="items"
            title="Import items"
          />
        </article>
      </div>
      <p className="field-hint">
        Downloaded files are saved on this computer. Handle them according to
        company policy.
      </p>
      <p className="field-hint">
        No partial import happens. If one row is invalid, the entire file is
        rejected.
      </p>
    </section>
  );
}
