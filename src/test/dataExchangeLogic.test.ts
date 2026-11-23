import { describe, expect, it } from "vitest";
import {
  createErrorReportCsv,
  createExportFileName,
  DATA_EXCHANGE_HEADERS,
  generateCsvTemplate,
  maskPreviewRows,
  parseCsvContent,
  parseImportErrors,
  validateImportFile,
} from "../features/masters/dataExchangeLogic";

describe("data exchange templates", () => {
  it.each(["parties", "products"] as const)(
    "uses the documented %s columns and a fake sample row",
    (kind) => {
      const lines = generateCsvTemplate(kind).split("\r\n");
      expect(lines[0]).toBe(DATA_EXCHANGE_HEADERS[kind].join(","));
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain("Example");
      expect(lines[1]).not.toBe(DATA_EXCHANGE_HEADERS[kind].join(","));
    },
  );
});

describe("CSV parsing", () => {
  it("preserves quoted commas, escaped quotes, and embedded newlines", () => {
    const header = DATA_EXCHANGE_HEADERS.parties.join(",");
    const csv = `${header}\ncustomer,"Smith, ""Sons""","Legal\nName",27AAAAA0000A1Z5,person@example.test,1234567890,27`;
    expect(parseCsvContent(csv, "parties").rows[0]).toEqual([
      "customer",
      'Smith, "Sons"',
      "Legal\nName",
      "27AAAAA0000A1Z5",
      "person@example.test",
      "1234567890",
      "27",
    ]);
  });

  it("ignores empty lines, strips a BOM, and counts only data rows", () => {
    const header = DATA_EXCHANGE_HEADERS.products.join(",");
    const parsed = parseCsvContent(
      `\uFEFF${header}\r\n\r\nproduct,Example,SKU,Description,unit,hsn,tax,none\r\n`,
      "products",
    );
    expect(parsed.headers).toEqual(DATA_EXCHANGE_HEADERS.products);
    expect(parsed.rows).toHaveLength(1);
  });

  it.each([
    ["quoted empty row", '""', [[""]]],
    [
      "quoted final field with CRLF",
      'customer,Example,Legal,27AAAAA0000A1Z5,a@example.test,1234567890,"27"\r\n',
      [
        [
          "customer",
          "Example",
          "Legal",
          "27AAAAA0000A1Z5",
          "a@example.test",
          "1234567890",
          "27",
        ],
      ],
    ],
    [
      "whitespace-only lines",
      " \t \r\ncustomer,Example,Legal,27AAAAA0000A1Z5,a@example.test,1234567890,27",
      [
        [
          "customer",
          "Example",
          "Legal",
          "27AAAAA0000A1Z5",
          "a@example.test",
          "1234567890",
          "27",
        ],
      ],
    ],
  ])("parses %s records", (_label, data, expectedRows) => {
    const header = DATA_EXCHANGE_HEADERS.parties.join(",");
    expect(parseCsvContent(`${header}\n${data}`, "parties").rows).toEqual(
      expectedRows,
    );
  });

  it.each([
    ["wrong header", "name,sku\nitem,1", "header must exactly match"],
    [
      "a header with the wrong column name",
      "type,display_name,legal_name,gstin,email,phone,state",
      "header must exactly match",
    ],
    ["empty file", " \r\n", "file is empty"],
    [
      "a quote inside an unquoted field",
      `${DATA_EXCHANGE_HEADERS.parties.join(",")}\nname"suffix`,
      "unexpected quote",
    ],
    [
      "unclosed quote",
      `${DATA_EXCHANGE_HEADERS.parties.join(",")}\n"open`,
      "unclosed",
    ],
    [
      "characters after quote",
      `${DATA_EXCHANGE_HEADERS.parties.join(",")}\n"a"x`,
      "after a closing quote",
    ],
  ])("rejects %s", (_label, csv, message) => {
    expect(() => parseCsvContent(csv, "parties")).toThrow(message);
  });

  it("rejects a CSV with more than 500 data rows", () => {
    const header = DATA_EXCHANGE_HEADERS.parties.join(",");
    const row =
      "customer,name,legal,27AAAAA0000A1Z5,a@example.test,1234567890,27";
    expect(() =>
      parseCsvContent(
        `${header}\n${Array(501).fill(row).join("\n")}`,
        "parties",
      ),
    ).toThrow("at most 500 data rows");
  });
});

describe("file selection and preview masking", () => {
  it.each([
    ["parties.CSV", 1, "csv"],
    ["products.XLSX", 1, "xlsx"],
    ["products.xlsx", 2 * 1024 * 1024, "xlsx"],
  ] as const)("accepts %s at the size boundary", (name, size, format) => {
    expect(validateImportFile(name, size)).toBe(format);
  });

  it.each([
    ["products.xls", 10, "Choose a .csv or .xlsx"],
    ["no-extension", 10, "Choose a .csv or .xlsx"],
    ["products.csv", 0, "file is empty"],
    ["products.csv", 2 * 1024 * 1024 + 1, "no larger than 2 MB"],
  ])("rejects %s with invalid file metadata", (name, size, message) => {
    expect(() => validateImportFile(name, size)).toThrow(message);
  });

  it("masks email and phone values and limits the preview to five rows", () => {
    const headers = ["name", "email", "phone"];
    const rows = Array.from({ length: 6 }, (_unused, index) => [
      `Person ${index}`,
      `person${index}@example.test`,
      `+1234567${78 + index}`,
    ]);
    expect(maskPreviewRows(headers, rows)).toEqual([
      ["Person 0", "p***@example.test", "+***78"],
      ["Person 1", "p***@example.test", "+***79"],
      ["Person 2", "p***@example.test", "+***80"],
      ["Person 3", "p***@example.test", "+***81"],
      ["Person 4", "p***@example.test", "+***82"],
    ]);
    expect(
      maskPreviewRows(headers, [["Bad address", "not-an-email", "12"]]),
    ).toEqual([["Bad address", "n***", "**"]]);
    expect(
      maskPreviewRows(headers, [["No email", "@example.test", ""]]),
    ).toEqual([["No email", "***@example.test", ""]]);
  });
});

describe("import error parsing and reports", () => {
  it.each([
    [
      "row-keyed errors",
      {
        message: "Some rows are invalid",
        errors: {
          "rows.3.email": ["Invalid email"],
          "row_5.phone": "Invalid phone",
        },
      },
      [
        { row: "3", field: "rows.3.email", message: "Invalid email" },
        { row: "5", field: "row_5.phone", message: "Invalid phone" },
      ],
    ],
    [
      "row-only errors",
      {
        message: "Invalid rows",
        errors: {
          "rows.3": ["This row is invalid"],
          "rows[4]": ["Another invalid row"],
        },
      },
      [
        {
          row: "3",
          field: "Row 3",
          message: "This row is invalid",
          rowOnly: true,
        },
        {
          row: "4",
          field: "Row 4",
          message: "Another invalid row",
          rowOnly: true,
        },
      ],
    ],
    [
      "non-row keys",
      { message: "Invalid upload", errors: { file: ["Unsupported format"] } },
      [{ row: "—", field: "file", message: "Unsupported format" }],
    ],
    [
      "string-only errors",
      { message: "Import rejected", errors: "The file could not be processed" },
      [{ row: "—", field: "—", message: "The file could not be processed" }],
    ],
    [
      "nested row-keyed errors",
      {
        message: "Nested failures",
        errors: {
          rows: {
            3: { email: ["Invalid email"] },
            row7: { phone: "Invalid phone" },
          },
        },
      },
      [
        { row: "3", field: "rows.3.email", message: "Invalid email" },
        { row: "7", field: "rows.row7.phone", message: "Invalid phone" },
      ],
    ],
    [
      "array-shaped errors",
      {
        message: "File errors",
        errors: ["Bad format", { file: "Unsupported" }],
      },
      [
        { row: "—", field: "—", message: "Bad format" },
        { row: "—", field: "file", message: "Unsupported" },
      ],
    ],
    [
      "blank error messages",
      { message: "No errors", errors: { file: "  " } },
      [],
    ],
    ["empty errors", { message: "No rows imported", errors: {} }, []],
  ])(
    "parses %s while retaining the top-level message",
    (_label, body, rows) => {
      expect(parseImportErrors(body)).toEqual({
        message: body.message,
        rows,
      });
    },
  );

  it("provides a fallback message for an empty payload", () => {
    expect(parseImportErrors(null)).toEqual({
      message: "The import failed.",
      rows: [],
    });
    expect(parseImportErrors([])).toEqual({
      message: "The import failed.",
      rows: [],
    });
  });

  it("quotes fields in the downloadable error report", () => {
    expect(
      createErrorReportCsv([
        { row: "2", field: "rows.2.name", message: 'Bad, "quoted"\nvalue' },
      ]),
    ).toBe('Row,Field,Message\r\n2,rows.2.name,"Bad, ""quoted""\nvalue"');
  });
});

it("creates a dated export name with a sanitised company name", () => {
  expect(
    createExportFileName(
      "parties",
      "München & Co. / Finance",
      "csv",
      new Date("2025-02-03T12:00:00Z"),
    ),
  ).toBe("parties-munchen-co-finance-2025-02-03.csv");
  expect(
    createExportFileName(
      "products",
      " & ",
      "xlsx",
      new Date("2025-02-03T12:00:00Z"),
    ),
  ).toBe("products-company-2025-02-03.xlsx");
});
