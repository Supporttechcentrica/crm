export const DATA_EXCHANGE_HEADERS = {
  parties: [
    "type",
    "display_name",
    "legal_name",
    "gstin",
    "email",
    "phone",
    "state_code",
  ],
  products: [
    "type",
    "name",
    "sku",
    "description",
    "unit_id",
    "hsn_sac_code_id",
    "tax_rate_id",
    "tracking_mode",
  ],
} as const;

export type ExchangeKind = keyof typeof DATA_EXCHANGE_HEADERS;
export type ExchangeFormat = "csv" | "xlsx";
export type ParsedCsv = { headers: string[]; rows: string[][] };
export type ImportErrorRow = {
  row: string;
  field: string;
  message: string;
  rowOnly?: boolean;
};
export type ParsedImportErrors = {
  message: string;
  rows: ImportErrorRow[];
};

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;

const sampleRows: Record<ExchangeKind, string[]> = {
  parties: [
    "customer",
    "Example Customer",
    "Example Customer",
    "GSTIN-EXAMPLE",
    "customer@example.test",
    "0000000000",
    "XX",
  ],
  products: [
    "product",
    "Example Product",
    "EXAMPLE-SKU-001",
    "Example item",
    "example-unit-id",
    "example-hsn-code-id",
    "example-tax-rate-id",
    "none",
  ],
};

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function generateCsvTemplate(kind: ExchangeKind): string {
  return [DATA_EXCHANGE_HEADERS[kind], sampleRows[kind]]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function parseCsvRecords(input: string): string[][] {
  const rows: string[][] = [];
  let fields: string[] = [];
  let value = "";
  let inQuotes = false;
  let afterQuote = false;
  let rowHasContent = false;

  const appendRow = () => {
    const row = [...fields, value];
    if (rowHasContent || row.length > 1 || row[0]?.trim() !== "") {
      rows.push(row);
    }
    fields = [];
    value = "";
    afterQuote = false;
    rowHasContent = false;
  };

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]!;

    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        value += character;
      }
      continue;
    }

    if (afterQuote) {
      if (character === ",") {
        fields.push(value);
        value = "";
        afterQuote = false;
        rowHasContent = true;
        continue;
      }
      if (character === "\r" || character === "\n") {
        appendRow();
        if (character === "\r" && input[index + 1] === "\n") index += 1;
        continue;
      }
      throw new Error("The CSV contains characters after a closing quote.");
    }

    if (character === '"') {
      if (value.length > 0) {
        throw new Error("The CSV contains an unexpected quote.");
      }
      inQuotes = true;
      rowHasContent = true;
      continue;
    }

    if (character === ",") {
      fields.push(value);
      value = "";
      rowHasContent = true;
      continue;
    }

    if (character === "\r" || character === "\n") {
      if (rowHasContent || fields.length > 0 || value.trim() !== "") {
        appendRow();
      } else {
        fields = [];
        value = "";
      }
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      continue;
    }

    value += character;
    rowHasContent ||= character.trim() !== "";
  }

  if (inQuotes) {
    throw new Error("The CSV contains an unclosed quoted field.");
  }
  if (rowHasContent || fields.length > 0 || value !== "" || afterQuote) {
    appendRow();
  }
  return rows;
}

export function parseCsvContent(
  content: string,
  kind: ExchangeKind,
): ParsedCsv {
  const input = content.replace(/^\uFEFF/, "");
  if (input.trim() === "") {
    throw new Error("The selected CSV file is empty.");
  }

  const records = parseCsvRecords(input);
  const headers = records[0];
  if (
    !headers ||
    headers.length !== DATA_EXCHANGE_HEADERS[kind].length ||
    !DATA_EXCHANGE_HEADERS[kind].every(
      (header, index) => headers[index] === header,
    )
  ) {
    throw new Error(
      `The CSV header must exactly match: ${DATA_EXCHANGE_HEADERS[kind].join(",")}`,
    );
  }

  const rows = records.slice(1);
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new Error(
      `The CSV may contain at most ${MAX_IMPORT_ROWS} data rows.`,
    );
  }
  return { headers, rows };
}

export function validateImportFile(
  fileName: string,
  size: number,
): ExchangeFormat {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension !== "csv" && extension !== "xlsx") {
    throw new Error("Choose a .csv or .xlsx file.");
  }
  if (size === 0) {
    throw new Error("The selected file is empty.");
  }
  if (size > MAX_IMPORT_FILE_BYTES) {
    throw new Error("The selected file must be no larger than 2 MB.");
  }
  return extension;
}

function maskEmail(value: string): string {
  if (!value) return value;
  const separator = value.indexOf("@");
  if (separator === 0) return `***${value}`;
  if (separator < 0) return `${value.charAt(0)}***`;
  return `${value.charAt(0)}***${value.slice(separator)}`;
}

function maskPhone(value: string): string {
  if (value.length <= 3) return "*".repeat(value.length);
  return `${value.charAt(0)}***${value.slice(-2)}`;
}

export function maskPreviewRows(
  headers: string[],
  rows: string[][],
): string[][] {
  const emailIndex = headers.indexOf("email");
  const phoneIndex = headers.indexOf("phone");
  return rows.slice(0, 5).map((row) =>
    row.map((value, index) => {
      if (index === emailIndex) return maskEmail(value);
      if (index === phoneIndex) return maskPhone(value);
      return value;
    }),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectErrorRows(
  value: unknown,
  key: string,
  rows: ImportErrorRow[],
): void {
  if (typeof value === "string") {
    if (value.trim()) {
      const row = extractRowNumber(key);
      const rowOnly =
        row !== undefined &&
        /^(?:rows?\.\d+|rows?\[\d+\]|row[_-]?\d+)$/i.test(key);
      rows.push({
        row: row ?? "—",
        field: rowOnly ? `Row ${row}` : key || "—",
        message: value,
        ...(rowOnly ? { rowOnly: true } : {}),
      });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectErrorRows(entry, key, rows));
    return;
  }
  if (isRecord(value)) {
    Object.entries(value).forEach(([childKey, childValue]) => {
      collectErrorRows(childValue, key ? `${key}.${childKey}` : childKey, rows);
    });
  }
}

function extractRowNumber(key: string): string | undefined {
  const delimiters = ".[]_-";
  const isBoundary = (character: string | undefined) =>
    character === undefined || delimiters.includes(character);
  const numbers = /\d+/g;
  let match = numbers.exec(key);
  while (match) {
    const before = match.index > 0 ? key[match.index - 1] : undefined;
    const after = key[match.index + match[0].length];
    if (isBoundary(before) && isBoundary(after)) return match[0];
    match = numbers.exec(key);
  }
  return /\brow(\d+)\b/i.exec(key)?.[1];
}

export function parseImportErrors(payload: unknown): ParsedImportErrors {
  const record = isRecord(payload) ? payload : {};
  const message =
    typeof record.message === "string" && record.message.trim()
      ? record.message
      : "The import failed.";
  const rows: ImportErrorRow[] = [];
  if (typeof record.errors === "string") {
    collectErrorRows(record.errors, "", rows);
  } else if (Array.isArray(record.errors)) {
    record.errors.forEach((entry) => collectErrorRows(entry, "", rows));
  } else if (isRecord(record.errors)) {
    Object.entries(record.errors).forEach(([key, value]) =>
      collectErrorRows(value, key, rows),
    );
  }
  return { message, rows };
}

export function createErrorReportCsv(rows: ImportErrorRow[]): string {
  return [
    ["Row", "Field", "Message"].map(csvCell).join(","),
    ...rows.map((row) =>
      [row.row, row.field, row.message].map(csvCell).join(","),
    ),
  ].join("\r\n");
}

export function createExportFileName(
  kind: ExchangeKind,
  companyName: string,
  format: ExchangeFormat,
  date = new Date(),
): string {
  const safeCompany =
    companyName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "company";
  return `${kind}-${safeCompany}-${date.toISOString().slice(0, 10)}.${format}`;
}
