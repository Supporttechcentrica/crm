import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { downloadFrontendPdf } from "./frontendPdf";
import {
  downloadSavedDocument,
  listSavedDocuments,
  type SavedDocumentType,
  type SavedPdfDocument,
} from "./pdfUpload";

type Props = {
  companyId: string;
  documentType: SavedDocumentType;
  documentId: string;
  preferredDownloadName?: string;
  reloadKey?: number;
};

function documentName(document: SavedPdfDocument, index: number): string {
  return (
    document.title?.trim() ||
    document.file_name ||
    document.filename ||
    document.name ||
    `Saved PDF ${index + 1}`
  );
}

function downloadName(
  document: SavedPdfDocument,
  index: number,
  preferredDownloadName?: string,
): string {
  if (preferredDownloadName) return preferredDownloadName;
  const name =
    document.file_name ??
    document.filename ??
    document.name ??
    documentName(document, index);
  return name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`;
}

function errorText(error: unknown): string {
  return getApiErrorMessage(error, "The saved PDF could not be loaded.");
}

export function SavedPdfDocuments({
  companyId,
  documentType,
  documentId,
  preferredDownloadName,
  reloadKey = 0,
}: Props) {
  const [documents, setDocuments] = useState<SavedPdfDocument[]>([]);
  const requestKey = JSON.stringify([
    companyId,
    documentType,
    documentId,
    reloadKey,
  ]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [listError, setListError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const loading = loadedKey !== requestKey;
  const error =
    downloadError || (listError?.key === requestKey ? listError.message : "");

  useEffect(() => {
    const controller = new AbortController();
    void listSavedDocuments(
      companyId,
      documentType,
      documentId,
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setDocuments(result);
          setListError(null);
          setLoadedKey(requestKey);
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setListError({ key: requestKey, message: errorText(caught) });
          setLoadedKey(requestKey);
        }
      });
    return () => controller.abort();
  }, [companyId, documentType, documentId, reloadKey, requestKey]);

  const download = async (document: SavedPdfDocument) => {
    if (downloadingId || !document.id) return;
    setDownloadingId(document.id);
    setDownloadError("");
    try {
      const pdf = await downloadSavedDocument(companyId, document.id);
      downloadFrontendPdf(
        pdf,
        downloadName(document, 0, preferredDownloadName),
      );
    } catch (caught) {
      setDownloadError(errorText(caught));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section aria-label="Saved PDFs">
      <h2>Saved PDFs</h2>
      {loading ? <p role="status">Loading saved PDFs…</p> : null}
      {error ? (
        <p role="alert">Could not load or download saved PDF: {error}</p>
      ) : null}
      {!loading && !error && documents.length === 0 ? (
        <p>No saved PDFs.</p>
      ) : null}
      {!loading && documents.length > 0 ? (
        <ul>
          {documents.map((document, index) => (
            <li key={document.id}>
              <span>{documentName(document, index)}</span>{" "}
              <button
                type="button"
                onClick={() => void download(document)}
                disabled={downloadingId !== null}
              >
                {downloadingId === document.id ? "Downloading…" : "Download"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
