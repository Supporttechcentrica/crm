export const MAX_JOURNAL_DOCUMENT_SIZE = 10 * 1024 * 1024;

const journalDocumentTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

export function journalDocumentFileError(file: File): string | null {
  if (file.size > MAX_JOURNAL_DOCUMENT_SIZE) {
    return "Choose a PDF, JPEG, or PNG file no larger than 10 MB.";
  }
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  const expectedType = journalDocumentTypes[extension];
  if (!expectedType || file.type.toLowerCase() !== expectedType) {
    return "Choose a PDF, JPEG, or PNG file.";
  }
  return null;
}

export function isGeneratedPdfDocument(
  title: string | null | undefined,
): boolean {
  const normalizedTitle = title?.trim().toLowerCase() ?? "";
  return ["invoice pdf", "receipt pdf", "journal voucher pdf"].some((prefix) =>
    normalizedTitle.startsWith(prefix),
  );
}
