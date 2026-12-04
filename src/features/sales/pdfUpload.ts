import { z } from "zod";
import {
  apiDownload,
  apiRequest,
  apiUpload,
  ApiError,
} from "../../shared/api/httpClient";

export type PdfDocumentType = "invoice" | "receipt" | "journal_voucher";

export const savedPdfDocumentSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    title: z.string().nullable().optional(),
    file_name: z.string().nullable().optional(),
    filename: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    mime_type: z.string().nullable().optional(),
    size: z.number().optional(),
    created_at: z.string().nullable().optional(),
  })
  .passthrough();

export type SavedPdfDocument = z.infer<typeof savedPdfDocumentSchema>;

const savedPdfListSchema = z.array(savedPdfDocumentSchema);

export async function uploadGeneratedPdf(
  companyId: string,
  pdf: Blob,
  filename: string,
  documentType: PdfDocumentType,
  documentId: string,
  email?: string,
): Promise<{ id: string; emailSent: boolean }> {
  const form = new FormData();
  form.append("file", pdf, filename);
  form.append("document_type", documentType);
  form.append("document_id", documentId);
  if (email?.trim()) form.append("email", email.trim());
  const response = await apiUpload<unknown>(
    "/api/v1/documents/pdf-upload",
    form,
    {
      scope: "company",
      companyId,
    },
  );
  const result = z
    .object({
      data: z.object({
        id: z.union([z.string(), z.number()]).transform(String),
        email_sent: z.boolean(),
      }),
    })
    .safeParse(response);
  if (!result.success) {
    throw new ApiError({
      status: 502,
      kind: "contract",
      message: "The server returned a malformed PDF upload response.",
    });
  }
  return {
    id: result.data.data.id,
    emailSent: result.data.data.email_sent,
  };
}

export type SavedDocumentType = PdfDocumentType | "purchase_invoice";

const savedDocumentListPaths: Record<
  SavedDocumentType,
  (id: string) => string
> = {
  invoice: (id) => `/api/v1/invoices/${encodeURIComponent(id)}/documents`,
  purchase_invoice: (id) =>
    `/api/v1/purchases/documents/${encodeURIComponent(id)}/documents`,
  receipt: (id) => `/api/v1/payments/${encodeURIComponent(id)}/documents`,
  journal_voucher: (id) =>
    `/api/v1/journals/${encodeURIComponent(id)}/documents`,
};

export async function listSavedDocuments(
  companyId: string,
  documentType: SavedDocumentType,
  documentId: string,
  signal?: AbortSignal,
): Promise<SavedPdfDocument[]> {
  const response = await apiRequest<unknown>(
    savedDocumentListPaths[documentType](documentId),
    { scope: "company", companyId, signal },
  );
  const payload =
    response && typeof response === "object" && "data" in response
      ? response.data
      : response;
  const rows =
    Array.isArray(payload) ||
    (payload && typeof payload === "object" && "data" in payload)
      ? Array.isArray(payload)
        ? payload
        : payload.data
      : null;
  const parsed = savedPdfListSchema.safeParse(rows);
  if (!parsed.success) {
    throw new ApiError({
      status: 502,
      kind: "contract",
      message: "The server returned malformed saved documents.",
    });
  }
  return parsed.data.filter(
    (document) =>
      document.mime_type === "application/pdf" ||
      (document.file_name ?? document.filename ?? document.name ?? "")
        .toLowerCase()
        .endsWith(".pdf"),
  );
}

export function downloadSavedDocument(
  companyId: string,
  documentId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  return apiDownload(
    `/api/v1/documents/${encodeURIComponent(documentId)}/download`,
    {
      scope: "company",
      companyId,
      signal,
    },
  );
}
