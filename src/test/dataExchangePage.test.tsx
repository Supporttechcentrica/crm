import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import type { Permission } from "../shared/permissions";

const exchangeMocks = vi.hoisted(() => ({
  getDataExchangeDataSource: vi.fn(),
  exportFile: vi.fn(),
  importFile: vi.fn(),
  getReferenceDataSource: vi.fn(),
  listUnits: vi.fn(),
  listHsnSacCodes: vi.fn(),
  listTaxRates: vi.fn(),
}));

vi.mock("../features/masters/dataExchangeDataSource", () => ({
  getDataExchangeDataSource: exchangeMocks.getDataExchangeDataSource,
}));

vi.mock("../features/masters/referenceDataSource", () => ({
  getReferenceDataSource: exchangeMocks.getReferenceDataSource,
}));

import DataExchangePage from "../features/masters/DataExchangePage";

const fullPermissions: Permission[] = [
  "data_exchange.view",
  "data_exchange.manage",
  "master.view",
];
const partiesHeader =
  "type,display_name,legal_name,gstin,email,phone,state_code";

function renderPage(permissions: Permission[] = fullPermissions) {
  return render(
    <MemoryRouter>
      <DataExchangePage
        permissions={permissions}
        companyId="C-101"
        companyName="Example Company"
      />
    </MemoryRouter>,
  );
}

function getSection(
  kind: "parties" | "products",
  operation: "export" | "import",
) {
  return screen.getByRole("region", { name: `${kind} ${operation}` });
}

function chooseFile(
  kind: "parties" | "products",
  operation: "export" | "import",
  file: File,
) {
  renderPage();
  const region = getSection(kind, operation);
  fireEvent.change(
    within(region).getByLabelText("Choose a .csv or .xlsx file"),
    {
      target: { files: [file] },
    },
  );
  return region;
}

function stubDownloads() {
  const createDescriptor = Object.getOwnPropertyDescriptor(
    URL,
    "createObjectURL",
  );
  const revokeDescriptor = Object.getOwnPropertyDescriptor(
    URL,
    "revokeObjectURL",
  );
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:download");
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeObjectURL,
  });
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  return {
    createObjectURL,
    revokeObjectURL,
    click,
    restore() {
      if (createDescriptor) {
        Object.defineProperty(URL, "createObjectURL", createDescriptor);
      } else {
        Reflect.deleteProperty(URL, "createObjectURL");
      }
      if (revokeDescriptor) {
        Object.defineProperty(URL, "revokeObjectURL", revokeDescriptor);
      } else {
        Reflect.deleteProperty(URL, "revokeObjectURL");
      }
      click.mockRestore();
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("Data Exchange page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    exchangeMocks.exportFile.mockResolvedValue(new Blob(["export"]));
    exchangeMocks.importFile.mockResolvedValue({
      message: "Import completed",
      imported_count: 1,
    });
    exchangeMocks.getDataExchangeDataSource.mockResolvedValue({
      exportFile: exchangeMocks.exportFile,
      importFile: exchangeMocks.importFile,
    });
    exchangeMocks.listUnits.mockResolvedValue({
      data: [{ id: "unit-1", name: "Metre" }],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    exchangeMocks.listHsnSacCodes.mockResolvedValue({
      data: [{ id: "hsn-1", code: "2468" }],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    exchangeMocks.listTaxRates.mockResolvedValue({
      data: [{ id: "tax-1", name: "GST", rate: 18 }],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    exchangeMocks.getReferenceDataSource.mockResolvedValue({
      listUnits: exchangeMocks.listUnits,
      listHsnSacCodes: exchangeMocks.listHsnSacCodes,
      listTaxRates: exchangeMocks.listTaxRates,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it.each([
    ["view only", ["data_exchange.view"], true, false],
    ["manage only", ["data_exchange.manage"], false, true],
    [
      "both data permissions without reference access",
      ["data_exchange.view", "data_exchange.manage"],
      true,
      true,
    ],
    ["reference access only", ["master.view"], false, false],
    ["neither permission", [], false, false],
  ] as const)(
    "keeps export and import permission gates independent for %s",
    async (_label, permissions, canExport, canImport) => {
      renderPage([...permissions]);
      if (canExport) {
        expect(
          await within(getSection("parties", "export")).findByRole("button", {
            name: "Export CSV",
          }),
        ).toBeVisible();
      } else {
        expect(
          screen.getAllByText(
            "Export is unavailable without data_exchange.view permission.",
          ),
        ).toHaveLength(2);
      }
      if (canImport) {
        expect(
          within(getSection("parties", "import")).getByLabelText(
            "Choose a .csv or .xlsx file",
          ),
        ).toBeInTheDocument();
      } else {
        expect(
          screen.getAllByText(
            "Import is unavailable without data_exchange.manage permission.",
          ),
        ).toHaveLength(2);
      }
      if (!canExport && !canImport) {
        expect(
          screen.getByText(
            "This page is read-only. You do not have data exchange permissions.",
          ),
        ).toBeVisible();
      }
    },
  );

  it("shows a mock-mode banner only when development mock mode is enabled", async () => {
    renderPage();
    expect(
      await screen.findByText(
        "Development mock data is enabled. Changes are not sent to the server.",
      ),
    ).toBeVisible();
  });

  it("fails closed when no company is selected or the data source cannot load", async () => {
    const missingCompanyView = render(
      <MemoryRouter>
        <DataExchangePage
          permissions={fullPermissions}
          companyId=""
          companyName=""
        />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select an active company",
    );
    expect(exchangeMocks.getDataExchangeDataSource).not.toHaveBeenCalled();
    missingCompanyView.unmount();

    exchangeMocks.getDataExchangeDataSource.mockRejectedValue(
      new Error("Data source unavailable"),
    );
    const unavailableView = renderPage(["data_exchange.view"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Data source unavailable",
    );
    unavailableView.unmount();
    vi.clearAllMocks();
    exchangeMocks.getDataExchangeDataSource.mockRejectedValue("unstructured");
    renderPage(["data_exchange.view"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The import request failed.",
    );
  });

  it("loads reference IDs only with master.view", async () => {
    const firstRender = renderPage(["data_exchange.manage", "master.view"]);
    expect(await screen.findByText("Metre — ID unit-1")).toBeVisible();
    expect(screen.getByText("2468 — ID hsn-1")).toBeVisible();
    expect(screen.getByText("GST (18%) — ID tax-1")).toBeVisible();
    expect(exchangeMocks.listUnits).toHaveBeenCalledWith(
      "C-101",
      { page: 1, per_page: 100 },
      expect.any(AbortSignal),
    );

    firstRender.unmount();
    vi.clearAllMocks();
    renderPage(["data_exchange.manage"]);
    expect(
      screen.getByText(
        "Reference IDs are available to users with master.view permission.",
      ),
    ).toBeVisible();
    expect(exchangeMocks.getReferenceDataSource).not.toHaveBeenCalled();
  });

  it("loads all reference pages and handles lists with no records", async () => {
    exchangeMocks.listUnits.mockImplementation(
      async (_companyId: string, params: { page: number }) => ({
        data:
          params.page === 1
            ? [{ id: "unit-1", name: "Metre" }]
            : [{ id: "unit-2", name: "Litre" }],
        current_page: params.page,
        last_page: 2,
        per_page: 100,
        total: 2,
      }),
    );
    exchangeMocks.listHsnSacCodes.mockResolvedValue({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 0,
    });
    exchangeMocks.listTaxRates.mockResolvedValue({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 0,
    });
    renderPage(["master.view"]);
    expect(await screen.findByText("Litre — ID unit-2")).toBeVisible();
    expect(exchangeMocks.listUnits).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("No reference records available.")).toHaveLength(
      2,
    );
  });

  it("shows a clear error when reference data cannot be loaded", async () => {
    exchangeMocks.getReferenceDataSource.mockRejectedValue(
      new Error("Reference data unavailable"),
    );
    renderPage(["master.view"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Reference data unavailable",
    );
  });

  it("previews CSV rows with masked email and phone values", async () => {
    const file = new File(
      [
        `${partiesHeader}\ncustomer,Example,Example,27AAAAA0000A1Z5,person@example.test,+1234567890,27`,
      ],
      "parties.csv",
      { type: "text/csv" },
    );
    const region = chooseFile("parties", "import", file);

    expect(await within(region).findByText("1 data row")).toBeVisible();
    expect(within(region).getByText("p***@example.test")).toBeVisible();
    expect(within(region).getByText("+***90")).toBeVisible();
    expect(
      within(region).queryByText("person@example.test"),
    ).not.toBeInTheDocument();
  });

  it("shows plural row counts and blank cells for short preview rows", async () => {
    const region = chooseFile(
      "parties",
      "import",
      new File(
        [
          `${partiesHeader}\ncustomer,Short row\nvendor,Complete,Complete,27AAAAA0000A1Z5,vendor@example.test,1234567890,27`,
        ],
        "short-rows.csv",
      ),
    );
    expect(await within(region).findByText("2 data rows")).toBeVisible();
    const rows = within(region).getAllByRole("row");
    const emptyCells = within(rows[1]).getAllByRole("cell");
    expect(emptyCells[6]).toHaveTextContent("");
  });

  it.each([
    [2048, "2.0 KB"],
    [1024 * 1024 + 1, "1.00 MB"],
  ])("formats the selected file size %i bytes", async (size, label) => {
    const region = chooseFile(
      "products",
      "import",
      new File([new Uint8Array(size)], "large.xlsx"),
    );
    expect(await within(region).findByText(label)).toBeVisible();
  });

  it("shows XLSX metadata without parsing a preview", async () => {
    const region = chooseFile(
      "products",
      "import",
      new File(["binary"], "items.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    expect(await within(region).findByText("items.xlsx")).toBeVisible();
    expect(within(region).getByText("6 B")).toBeVisible();
    expect(within(region).queryByRole("table")).not.toBeInTheDocument();
  });

  it("falls back to FileReader when File.text is unavailable", async () => {
    const file = new File(
      [
        `${partiesHeader}\ncustomer,Example,Legal,27AAAAA0000A1Z5,a@example.test,1234567890,27`,
      ],
      "reader-fallback.csv",
    );
    Object.defineProperty(file, "text", {
      configurable: true,
      value: undefined,
    });
    const region = chooseFile("parties", "import", file);
    expect(await within(region).findByText("1 data row")).toBeVisible();
  });

  it.each([
    [
      "non-string reader result",
      "load",
      null,
      "The selected CSV file could not be read.",
    ],
    [
      "reader error",
      "error",
      new DOMException("read failed"),
      "The selected file could not be read.",
    ],
    [
      "reader error without detail",
      "error",
      null,
      "The selected CSV file could not be read.",
    ],
  ] as const)(
    "reports a %s instead of uploading",
    async (_label, eventType, readerError, message) => {
      vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (
        this: FileReader,
        _file: Blob,
        _encoding?: string,
      ) {
        void _file;
        void _encoding;
        if (eventType === "load") {
          Object.defineProperty(this, "result", {
            configurable: true,
            value: new ArrayBuffer(1),
          });
          this.onload?.call(
            this,
            new ProgressEvent("load") as ProgressEvent<FileReader>,
          );
          return;
        }
        Object.defineProperty(this, "error", {
          configurable: true,
          value: readerError,
        });
        this.onerror?.call(
          this,
          new ProgressEvent("error") as ProgressEvent<FileReader>,
        );
      });
      const file = new File(["csv"], "unreadable.csv");
      Object.defineProperty(file, "text", {
        configurable: true,
        value: undefined,
      });
      const region = chooseFile("parties", "import", file);
      expect(await within(region).findByRole("alert")).toHaveTextContent(
        message,
      );
      expect(exchangeMocks.importFile).not.toHaveBeenCalled();
    },
  );

  it("downloads the exact CSV template from the import card", async () => {
    const downloads = stubDownloads();
    try {
      renderPage();
      const region = getSection("parties", "import");
      const button = within(region).getByRole("button", {
        name: "Download template",
      });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);
      expect(downloads.createObjectURL).toHaveBeenCalledOnce();
      expect(downloads.createObjectURL.mock.calls[0][0]).toMatchObject({
        type: "text/csv;charset=utf-8",
      });
      expect(downloads.click).toHaveBeenCalledOnce();
      expect(downloads.revokeObjectURL).toHaveBeenCalledWith("blob:download");
    } finally {
      downloads.restore();
    }
  });

  it("downloads successful exports with a sanitised company filename", async () => {
    const downloads = stubDownloads();
    try {
      renderPage(["data_exchange.view"]);
      const region = getSection("parties", "export");
      fireEvent.click(
        await within(region).findByRole("button", { name: "Export CSV" }),
      );
      expect(
        await within(region).findByText(/Downloaded parties-example-company-/),
      ).toBeVisible();
      expect(downloads.createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ size: 6 }),
      );
      expect(downloads.click).toHaveBeenCalledOnce();
    } finally {
      downloads.restore();
    }
  });

  it("supports drag-and-drop file selection", async () => {
    renderPage();
    const region = getSection("parties", "import");
    const file = new File(
      [
        `${partiesHeader}\ncustomer,Example,Example,27AAAAA0000A1Z5,a@example.test,1234567890,27`,
      ],
      "dropped.csv",
      { type: "text/csv" },
    );
    fireEvent.drop(
      within(region).getByLabelText("Choose or drop a parties file"),
      {
        dataTransfer: { files: [file] },
      },
    );
    expect(await within(region).findByText("dropped.csv")).toBeVisible();
  });

  it.each(["resolves", "rejects"] as const)(
    "keeps the most recently selected file when an earlier read %s",
    async (outcome) => {
      let resolveOldRead!: (value: string) => void;
      let rejectOldRead!: (reason: Error) => void;
      const oldFile = new File(["old"], "old.csv");
      Object.defineProperty(oldFile, "text", {
        configurable: true,
        value: () =>
          new Promise<string>((resolve, reject) => {
            resolveOldRead = resolve;
            rejectOldRead = reject;
          }),
      });
      const newFile = new File(
        [
          `${partiesHeader}\ncustomer,Latest,Latest,27AAAAA0000A1Z5,new@example.test,1234567890,27`,
        ],
        "latest.csv",
      );
      const region = chooseFile("parties", "import", oldFile);
      fireEvent.change(
        within(region).getByLabelText("Choose a .csv or .xlsx file"),
        { target: { files: [newFile] } },
      );
      expect(await within(region).findByText("latest.csv")).toBeVisible();

      if (outcome === "resolves") {
        resolveOldRead(
          `${partiesHeader}\ncustomer,Old,Old,27AAAAA0000A1Z5,old@example.test,1234567890,27`,
        );
      } else {
        rejectOldRead(new Error("Old file read failed"));
      }
      await waitFor(() => {
        expect(within(region).getByText("latest.csv")).toBeVisible();
        expect(within(region).queryByText("old.csv")).toBeNull();
      });
    },
  );

  it("ignores file input and drop events without a file", () => {
    renderPage();
    const region = getSection("parties", "import");
    fireEvent.change(
      within(region).getByLabelText("Choose a .csv or .xlsx file"),
      { target: { files: [] } },
    );
    fireEvent.drop(
      within(region).getByLabelText("Choose or drop a parties file"),
      { dataTransfer: { files: [] } },
    );
    expect(
      within(region).queryByRole("button", { name: "Review and upload" }),
    ).toBeNull();
  });

  it("aborts an in-flight company request when the selected company changes", async () => {
    let requestSignal: AbortSignal | undefined;
    exchangeMocks.exportFile.mockImplementation(
      (
        _companyId: string,
        _kind: string,
        _format: string,
        signal: AbortSignal,
      ) =>
        new Promise((_resolve, reject) => {
          requestSignal = signal;
          signal.addEventListener("abort", () =>
            reject(
              new ApiError({
                status: 0,
                kind: "aborted",
                message: "The request was cancelled.",
              }),
            ),
          );
        }),
    );
    const view = renderPage();
    fireEvent.click(
      await within(getSection("parties", "export")).findByRole("button", {
        name: "Export CSV",
      }),
    );
    fireEvent.click(
      within(getSection("parties", "export")).getByRole("button", {
        name: "Export CSV",
      }),
    );
    await waitFor(() => expect(requestSignal).toBeDefined());
    expect(exchangeMocks.exportFile).toHaveBeenCalledOnce();
    const previousSignal = requestSignal;

    view.rerender(
      <MemoryRouter>
        <DataExchangePage
          permissions={fullPermissions}
          companyId="C-102"
          companyName="Second Company"
        />
      </MemoryRouter>,
    );
    await waitFor(() => expect(previousSignal?.aborted).toBe(true));
  });

  it.each([
    ["late success", "resolve", "resolve"],
    ["late failures", "reject", "reject"],
  ] as const)(
    "ignores %s from the previous company",
    async (_label, sourceOutcome, referenceOutcome) => {
      const oldSource = deferred<{
        exportFile: typeof exchangeMocks.exportFile;
        importFile: typeof exchangeMocks.importFile;
      }>();
      const oldUnits = deferred<{
        data: { id: string; name: string }[];
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
      }>();
      const oldCodes = deferred<{
        data: { id: string; code: string }[];
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
      }>();
      exchangeMocks.getDataExchangeDataSource.mockImplementationOnce(
        () => oldSource.promise,
      );
      exchangeMocks.listUnits.mockImplementationOnce(() => oldUnits.promise);
      exchangeMocks.listHsnSacCodes.mockImplementationOnce(
        () => oldCodes.promise,
      );
      const view = renderPage();
      await waitFor(() =>
        expect(exchangeMocks.listUnits).toHaveBeenCalledOnce(),
      );

      view.rerender(
        <MemoryRouter>
          <DataExchangePage
            permissions={fullPermissions}
            companyId="C-102"
            companyName="Second Company"
          />
        </MemoryRouter>,
      );
      expect(await screen.findByText("Metre — ID unit-1")).toBeVisible();

      if (referenceOutcome === "resolve") {
        oldUnits.resolve({
          data: [{ id: "stale-unit", name: "Stale unit" }],
          current_page: 1,
          last_page: 1,
          per_page: 100,
          total: 1,
        });
        oldCodes.resolve({
          data: [{ id: "stale-code", code: "STALE" }],
          current_page: 1,
          last_page: 1,
          per_page: 100,
          total: 1,
        });
      } else {
        oldUnits.reject(new Error("Previous company request failed"));
      }

      if (sourceOutcome === "resolve") {
        oldSource.resolve({
          exportFile: exchangeMocks.exportFile,
          importFile: exchangeMocks.importFile,
        });
      } else {
        oldSource.reject(new Error("Previous company source failed"));
      }
      await waitFor(() => {
        expect(
          within(getSection("parties", "export")).getByRole("button", {
            name: "Export CSV",
          }),
        ).toBeEnabled();
      });
      expect(screen.queryByText("Stale unit — ID stale-unit")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each([
    ["missing Retry-After", undefined, "1 second", true],
    ["multiple seconds", 2, "2 seconds", false],
  ] as const)(
    "shows an explicit export countdown for %s",
    async (_label, retryAfterSeconds, expectedText, waitForExpiry) => {
      exchangeMocks.exportFile.mockRejectedValue(
        new ApiError({
          status: 429,
          message: "Too many requests",
          retryAfterSeconds,
        }),
      );
      renderPage(["data_exchange.view"]);
      const region = getSection("parties", "export");
      fireEvent.click(
        await within(region).findByRole("button", { name: "Export CSV" }),
      );
      expect(
        await within(region).findByText(
          `Try exporting again in ${expectedText}.`,
        ),
      ).toBeVisible();
      if (waitForExpiry) {
        await new Promise((resolve) => window.setTimeout(resolve, 1100));
        await waitFor(() =>
          expect(within(region).queryByText(/Try exporting again/)).toBeNull(),
        );
      }
      expect(exchangeMocks.exportFile).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["parties", "2 parties imported", "/masters/parties"],
    ["products", "3 items imported", "/masters/items"],
  ] as const)(
    "requires confirmation before importing %s and links to its records",
    async (kind, message, href) => {
      exchangeMocks.importFile.mockResolvedValue({
        imported_count: kind === "parties" ? 2 : 3,
      });
      const region = chooseFile(
        kind,
        "import",
        new File(["csv"], `${kind}.xlsx`),
      );
      fireEvent.click(
        await within(region).findByRole("button", {
          name: "Review and upload",
        }),
      );
      const dialog = screen.getByRole("dialog", { name: "Confirm import" });
      expect(dialog).toHaveTextContent(
        "This creates new records only. Existing records are not updated or merged. If any row is invalid, nothing is imported.",
      );
      expect(exchangeMocks.importFile).not.toHaveBeenCalled();

      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirm and upload" }),
      );
      await waitFor(() =>
        expect(within(region).getByRole("status")).toHaveTextContent(message),
      );
      expect(within(region).queryByText(/imported_count/)).toBeNull();
      expect(exchangeMocks.importFile).toHaveBeenCalledOnce();
      expect(
        within(region).getByRole("link", { name: "view records" }),
      ).toHaveAttribute("href", href);
    },
  );

  it("uses the import-completed fallback when the server returns no result", async () => {
    exchangeMocks.importFile.mockResolvedValue(null);
    const region = chooseFile(
      "products",
      "import",
      new File(["xlsx"], "items.xlsx"),
    );
    fireEvent.click(
      await within(region).findByRole("button", { name: "Review and upload" }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Confirm and upload",
      }),
    );
    expect(await within(region).findByText(/Import completed/)).toBeVisible();
  });

  it("guards double submit and preserves the file after a 413 response", async () => {
    exchangeMocks.importFile.mockRejectedValue(
      new ApiError({ status: 413, message: "Upload too large" }),
    );
    const region = chooseFile(
      "products",
      "import",
      new File(["xlsx"], "items.xlsx"),
    );
    fireEvent.click(
      await within(region).findByRole("button", { name: "Review and upload" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Confirm import" });
    const uploadButton = within(dialog).getByRole("button", {
      name: "Confirm and upload",
    });
    fireEvent.click(uploadButton);
    fireEvent.click(uploadButton);

    expect(await within(region).findByRole("alert")).toHaveTextContent(
      "The server rejected the selected file because it is too large (413).",
    );
    expect(exchangeMocks.importFile).toHaveBeenCalledOnce();
    expect(within(region).getByText("items.xlsx")).toBeVisible();
  });

  it.each([
    ["rows.2.email", "rows.2.email", false],
    ["rows.3", "Row 3", true],
  ])(
    "renders tolerant 422 row key %s and its row-only guidance",
    async (errorKey, fieldName, showsRowNote) => {
      exchangeMocks.importFile.mockRejectedValue(
        new ApiError({
          status: 422,
          message: "Some rows are invalid",
          errors: { [errorKey]: ["Invalid email address"] },
        }),
      );
      const region = chooseFile(
        "parties",
        "import",
        new File(["xlsx"], "parties.xlsx"),
      );
      fireEvent.click(
        await within(region).findByRole("button", {
          name: "Review and upload",
        }),
      );
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Confirm and upload",
        }),
      );

      expect(await within(region).findByRole("alert")).toHaveTextContent(
        "Some rows are invalid",
      );
      expect(
        within(region).getByText(errorKey === "rows.3" ? "3" : "2"),
      ).toBeVisible();
      expect(within(region).getByText(fieldName)).toBeVisible();
      expect(within(region).getByText("Invalid email address")).toBeVisible();
      const rowNote = within(region).queryByText(
        "Row numbers match the lines in your file; the header is row 1.",
      );
      if (showsRowNote) expect(rowNote).toBeVisible();
      else expect(rowNote).toBeNull();
      expect(
        within(region).getByRole("button", {
          name: "Download error report (CSV)",
        }),
      ).toBeVisible();
      expect(within(region).getByText("parties.xlsx")).toBeVisible();
    },
  );

  it("downloads the CSV report for returned row errors", async () => {
    const downloads = stubDownloads();
    try {
      exchangeMocks.importFile.mockRejectedValue(
        new ApiError({
          status: 422,
          message: "Invalid rows",
          errors: { "rows.2.name": ["Name is required"] },
        }),
      );
      const region = chooseFile(
        "parties",
        "import",
        new File(["xlsx"], "parties.xlsx"),
      );
      fireEvent.click(
        await within(region).findByRole("button", {
          name: "Review and upload",
        }),
      );
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Confirm and upload",
        }),
      );
      fireEvent.click(
        await within(region).findByRole("button", {
          name: "Download error report (CSV)",
        }),
      );
      expect(downloads.createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8" }),
      );
    } finally {
      downloads.restore();
    }
  });

  it("shows a clear 403 import error and keeps the selected file", async () => {
    exchangeMocks.importFile.mockRejectedValue(
      new ApiError({ status: 403, message: "Import permission denied" }),
    );
    const region = chooseFile(
      "parties",
      "import",
      new File(["xlsx"], "parties.xlsx"),
    );
    fireEvent.click(
      await within(region).findByRole("button", { name: "Review and upload" }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Confirm and upload",
      }),
    );
    expect(await within(region).findByRole("alert")).toHaveTextContent(
      "Import permission denied",
    );
    expect(within(region).getByText("parties.xlsx")).toBeVisible();
  });

  it.each([
    [
      "403",
      new ApiError({ status: 403, message: "Permission denied" }),
      "Permission denied",
    ],
    [
      "403 without a server message",
      new ApiError({ status: 403, message: "" }),
      "You do not have permission to export.",
    ],
    [
      "network",
      new ApiError({
        status: 0,
        kind: "network",
        message: "Network unavailable",
      }),
      "Network unavailable",
    ],
  ])(
    "shows an explicit %s export failure",
    async (_label, failure, message) => {
      exchangeMocks.exportFile.mockRejectedValue(failure);
      renderPage();
      fireEvent.click(
        await within(getSection("parties", "export")).findByRole("button", {
          name: "Export CSV",
        }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(exchangeMocks.exportFile).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["missing Retry-After", undefined, "1 second", true],
    ["multiple seconds", 2, "2 seconds", false],
  ] as const)(
    "counts down after a 429 with %s and never auto-retries",
    async (_label, retryAfterSeconds, expectedText, waitForExpiry) => {
      exchangeMocks.importFile.mockRejectedValue(
        new ApiError({
          status: 429,
          message: "Too many requests",
          retryAfterSeconds,
        }),
      );
      const region = chooseFile(
        "parties",
        "import",
        new File(["xlsx"], "parties.xlsx"),
      );
      fireEvent.click(
        await within(region).findByRole("button", {
          name: "Review and upload",
        }),
      );
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Confirm and upload",
        }),
      );

      expect(
        await within(region).findByText(
          `Try importing again in ${expectedText}.`,
        ),
      ).toBeVisible();
      if (waitForExpiry) {
        await new Promise((resolve) => window.setTimeout(resolve, 1100));
        await waitFor(() =>
          expect(within(region).queryByText(/Try importing again/)).toBeNull(),
        );
      }
      expect(exchangeMocks.importFile).toHaveBeenCalledOnce();
      expect(within(region).getByText("parties.xlsx")).toBeVisible();
    },
  );

  it("reports invalid local files without sending a request", async () => {
    const region = chooseFile(
      "parties",
      "import",
      new File(["contents"], "parties.txt"),
    );
    expect(await within(region).findByRole("alert")).toHaveTextContent(
      "Choose a .csv or .xlsx file.",
    );
    expect(exchangeMocks.importFile).not.toHaveBeenCalled();
  });
});
