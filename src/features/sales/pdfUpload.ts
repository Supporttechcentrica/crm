import { apiUpload } from "../../shared/api/httpClient";

export type PdfDocumentType = "invoice" | "receipt" | "journal_voucher";

export async function uploadGeneratedPdf(
  companyId: string,
  pdf: Blob,
  filename: string,
  documentType: PdfDocumentType,
  documentId: string,
  email: string | null | undefined,
): Promise<void> {
  const recipient = email?.trim();
  if (!recipient) {
    throw new Error(
      "The document has no saved party email address, so its PDF was not uploaded.",
    );
  }

  const form = new FormData();
  form.append("file", pdf, filename);
  form.append("document_type", documentType);
  form.append("document_id", documentId);
  form.append("email", recipient);
  await apiUpload<unknown>("/api/v1/documents/pdf-upload", form, {
    scope: "company",
    companyId,
  });
}
