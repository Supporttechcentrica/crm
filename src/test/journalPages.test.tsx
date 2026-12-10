import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { addMoney } from "../shared/lib/money";
import type {
  JournalCreateInput,
  JournalUpdateInput,
} from "../features/accounting/journalLogic";
import {
  JournalDetailPage,
  JournalFormPage,
  JournalListPage,
} from "../features/accounting/JournalPages";
import type {
  JournalAccount,
  JournalDetail,
  JournalFinancialYear,
} from "../features/accounting/journalSchemas";

const mocks = vi.hoisted(() => ({
  getDataSource: vi.fn(),
  getCompanySettingsDataSource: vi.fn(),
  getCompanyProfile: vi.fn(),
  getCompanySellerSettings: vi.fn(),
  getPartyDataSource: vi.fn(),
  getParty: vi.fn(),
  getPaymentDataSource: vi.fn(),
  listPaymentMethods: vi.fn(),
  getPayment: vi.fn(),
  listParties: vi.fn(),
  list: vi.fn(),
  listAccounts: vi.fn(),
  createAccount: vi.fn(),
  listOpenFinancialYears: vi.fn(),
  listFinancialYears: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  uploadDocument: vi.fn(),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
  post: vi.fn(),
  deleteDraft: vi.fn(),
  generatePdfBlob: vi.fn(),
  downloadGeneratedPdf: vi.fn(),
  printHtmlDocument: vi.fn(),
  downloadSavedDocument: vi.fn(),
  uploadGeneratedPdf: vi.fn(),
}));

vi.mock("../features/accounting/journalDataSource", () => ({
  getJournalDataSource: mocks.getDataSource,
}));

vi.mock("../features/admin/companySettingsDataSource", () => ({
  getCompanySettingsDataSource: mocks.getCompanySettingsDataSource,
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: mocks.getPartyDataSource,
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: mocks.getPaymentDataSource,
}));

vi.mock("../features/sales/frontendPdf", async () => {
  const actual = await vi.importActual<
    typeof import("../features/sales/frontendPdf")
  >("../features/sales/frontendPdf");
  return {
    ...actual,
    generateFrontendPdfBlob: mocks.generatePdfBlob,
    downloadFrontendPdf: mocks.downloadGeneratedPdf,
    printHtmlDocument: mocks.printHtmlDocument,
  };
});

vi.mock("../features/sales/pdfUpload", () => ({
  downloadSavedDocument: mocks.downloadSavedDocument,
  uploadGeneratedPdf: mocks.uploadGeneratedPdf,
}));

const financialYear: JournalFinancialYear = {
  id: "fy-1",
  name: "2026-27",
  start_date: "2020-04-01T00:00:00.000Z",
  end_date: "2030-03-31T00:00:00.000Z",
  status: "open",
  is_current: true,
};

const accounts: JournalAccount[] = [
  {
    id: "cash",
    code: "1001",
    name: "Cash",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "income",
    code: "4001",
    name: "Income",
    type: "income",
    is_active: true,
    is_group: false,
  },
  {
    id: "company-ledger",
    code: "025305501322",
    name: "Example Company",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "sys-ar",
    code: "SYS-AR",
    name: "Trade receivables",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "sys-ap",
    code: "SYS-AP",
    name: "Trade payables",
    type: "liability",
    is_active: true,
    is_group: false,
  },
];

const baseEntry: JournalDetail = {
  id: "journal-1",
  financial_year_id: "fy-1",
  document_type: "journal",
  document_number: null,
  entry_date: "2026-04-02T00:00:00.000Z",
  name: "Opening journal",
  reference: "ref-1",
  narration: "Opening entry",
  status: "draft",
  total_debit: "100.00",
  total_credit: "100.00",
  created_by: "user-1",
  created_at: "2026-04-02T10:00:00.000Z",
  financial_year: financialYear,
  creator: { name: "Finance user" },
  lines: [
    {
      id: "line-1",
      line_number: 1,
      account_id: "cash",
      description: "Cash",
      debit: "100.00",
      credit: "0.00",
      account: accounts[0],
    },
    {
      id: "line-2",
      line_number: 2,
      account_id: "income",
      description: null,
      debit: "0.00",
      credit: "100.00",
      account: accounts[1],
    },
  ],
};

const source = {
  list: mocks.list,
  listAccounts: mocks.listAccounts,
  createAccount: mocks.createAccount,
  listOpenFinancialYears: mocks.listOpenFinancialYears,
  listFinancialYears: mocks.listFinancialYears,
  get: mocks.get,
  create: mocks.create,
  update: mocks.update,
  uploadDocument: mocks.uploadDocument,
  listDocuments: mocks.listDocuments,
  deleteDocument: mocks.deleteDocument,
  post: mocks.post,
  deleteDraft: mocks.deleteDraft,
};

const companySettingsSource = {
  getProfile: mocks.getCompanyProfile,
  getSellerSettings: mocks.getCompanySellerSettings,
};

function entryForInput(
  id: string,
  input: JournalCreateInput | JournalUpdateInput,
): JournalDetail {
  const lines = input.lines.map((line, index) => {
    const account = accounts.find((item) => item.id === line.account_id);
    return {
      id: `saved-line-${index + 1}`,
      line_number: index + 1,
      account_id: line.account_id,
      party_id: line.party_id ?? null,
      description: line.description ?? null,
      debit: line.debit,
      credit: line.credit,
      account,
    };
  });
  return {
    ...baseEntry,
    id,
    financial_year_id:
      "financial_year_id" in input
        ? input.financial_year_id
        : baseEntry.financial_year_id,
    entry_date: `${input.entry_date}T00:00:00.000Z`,
    name: input.name,
    payment_method: input.payment_method ?? null,
    reference: input.reference ?? null,
    narration: input.narration,
    total_debit: addMoney(...lines.map((line) => line.debit)),
    total_credit: addMoney(...lines.map((line) => line.credit)),
    lines,
  };
}

function CurrentRoute() {
  const location = useLocation();
  return (
    <output aria-label="Current route">
      {location.pathname}
      {location.search}
    </output>
  );
}

function renderAt(
  initialEntry: string,
  permissions: Array<
    "accounting.view" | "accounting.manage" | "sales.manage"
  > = ["accounting.view", "accounting.manage"],
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CurrentRoute />
      <Routes>
        <Route
          path="/accounting/journals"
          element={
            <JournalListPage companyId="company-1" permissions={permissions} />
          }
        />
        <Route
          path="/accounting/journals/new"
          element={
            <JournalFormPage
              companyId="company-1"
              companyNames={["Example Company"]}
              permissions={permissions}
            />
          }
        />
        <Route
          path="/accounting/journals/:id/edit"
          element={
            <JournalFormPage
              companyId="company-1"
              companyNames={["Example Company"]}
              permissions={permissions}
            />
          }
        />
        <Route
          path="/accounting/journals/:id"
          element={
            <JournalDetailPage
              companyId="company-1"
              permissions={permissions}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillBalancedDraft(
  secondAccountValue = "party-customer:party-customer",
) {
  await screen.findByLabelText(/^Narration/);
  fireEvent.change(screen.getByLabelText(/^Voucher name/), {
    target: { value: "Cash opening" },
  });
  fireEvent.change(screen.getByLabelText(/^Narration/), {
    target: { value: "Cash opening journal" },
  });
  fireEvent.change(screen.getByLabelText("Party for line 2"), {
    target: { value: secondAccountValue },
  });
  fireEvent.change(screen.getByLabelText("Debit for line 1"), {
    target: { value: "0.10" },
  });
  fireEvent.change(screen.getByLabelText("Credit for line 2"), {
    target: { value: "0.10" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDataSource.mockResolvedValue(source);
  mocks.getCompanySettingsDataSource.mockReturnValue(companySettingsSource);
  mocks.getCompanyProfile.mockResolvedValue({
    legal_name: "Centrica One Finance Limited",
    trade_name: "Centrica One",
    address: "12 Finance Street",
    state_code: "MH",
    postal_code: "400001",
    gstin: "27ABCDE1234F1Z5",
    pan: "ABCDE1234F",
    company_code: "CO-01",
    email: "finance@example.test",
    phone: "+91 22 1234 5678",
    website: "centricaone.example",
  });
  mocks.getCompanySellerSettings.mockResolvedValue({
    logo_data_uri: null,
  });
  mocks.getPartyDataSource.mockResolvedValue({
    list: mocks.listParties,
    get: mocks.getParty,
  });
  mocks.getPaymentDataSource.mockResolvedValue({
    paymentMethods: mocks.listPaymentMethods,
    get: mocks.getPayment,
  });
  mocks.getPayment.mockResolvedValue({ direction: "payment" });
  mocks.listPaymentMethods.mockResolvedValue([
    { value: "cash", name: "Cash", is_active: true },
    {
      value: "bank_transfer",
      name: "Bank Transfer",
      is_active: true,
    },
  ]);
  mocks.listParties.mockResolvedValue({
    data: [
      {
        id: "party-customer",
        type: "customer",
        display_name: "Acme Customer",
        is_active: true,
        addresses: [],
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 1,
  });
  mocks.list.mockResolvedValue({
    data: [baseEntry],
    current_page: 1,
    last_page: 2,
    per_page: 25,
    total: 26,
  });
  mocks.listAccounts.mockResolvedValue({ data: accounts, capped: false });
  mocks.createAccount.mockImplementation(
    async (_companyId: string, input: { code: string; name: string }) => ({
      id: "new-asset-account",
      ...input,
      type: "asset",
      is_active: true,
      is_group: false,
    }),
  );
  mocks.listOpenFinancialYears.mockResolvedValue([financialYear]);
  mocks.listFinancialYears.mockResolvedValue([
    financialYear,
    {
      ...financialYear,
      id: "fy-closed",
      name: "2025-26",
      status: "closed",
    },
  ]);
  mocks.get.mockResolvedValue(baseEntry);
  mocks.create.mockImplementation(
    async (_companyId: string, input: JournalCreateInput) =>
      entryForInput("journal-created", input),
  );
  mocks.update.mockImplementation(
    async (_companyId: string, id: string, input: JournalUpdateInput) =>
      entryForInput(id, input),
  );
  mocks.uploadDocument.mockResolvedValue(undefined);
  mocks.deleteDocument.mockResolvedValue(undefined);
  mocks.post.mockResolvedValue({
    responseStatus: 200,
    journal: {
      ...baseEntry,
      status: "posted",
      document_number: "JV-2026-27-000001",
      posted_at: "2026-04-02T10:00:00.000Z",
      poster: { name: "Finance user" },
    },
  });
  mocks.deleteDraft.mockResolvedValue(undefined);
  mocks.listDocuments.mockResolvedValue([]);
  mocks.generatePdfBlob.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  mocks.uploadGeneratedPdf.mockResolvedValue({
    id: "saved-1",
    emailSent: false,
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(window, "print").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("journal voucher list and permissions", () => {
  it("hides journals generated from customer receipts", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        { ...baseEntry, id: "invoice-journal", name: "Invoice journal" },
        {
          ...baseEntry,
          id: "receipt-journal",
          name: "Receipt journal",
          source_type: "payment",
          source_id: "receipt-1",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 2,
    });
    mocks.getPayment.mockResolvedValueOnce({ direction: "receipt" });
    renderAt("/accounting/journals");

    expect(await screen.findByText("Invoice journal")).toBeVisible();
    expect(screen.queryByText("Receipt journal")).not.toBeInTheDocument();
    expect(mocks.getPayment).toHaveBeenCalledWith(
      "company-1",
      "receipt-1",
      expect.any(AbortSignal),
    );
  });

  it("keeps payment-generated journals when the payment is not a receipt", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...baseEntry,
          id: "payment-journal",
          name: "Supplier payment journal",
          source_type: "payment",
          source_id: "payment-1",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    mocks.getPayment.mockResolvedValueOnce({ direction: "payment" });
    renderAt("/accounting/journals");

    expect(await screen.findByText("Supplier payment journal")).toBeVisible();
  });

  it("keeps the voucher name visible while optional columns can be hidden", async () => {
    renderAt("/accounting/journals");
    await screen.findByText("Opening journal");
    expect(
      screen.getByRole("columnheader", { name: "Voucher Name" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("columnheader", { name: "Narration" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Opening entry")).not.toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Columns" })
        .closest(".jv-list-controls"),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Reference" }));

    expect(
      screen.queryByRole("columnheader", { name: "Reference" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Voucher ID" }),
    ).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "Voucher Name" }),
    ).toBeVisible();
    const row = screen.getAllByRole("row")[1];
    expect(row.querySelectorAll("td")).toHaveLength(8);
  });

  it("uses the plural Vouchers label in journal pagination", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [baseEntry, { ...baseEntry, id: "journal-2" }],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 2,
    });
    renderAt("/accounting/journals");

    expect(await screen.findByText("Page 1 · 2 Vouchers")).toBeVisible();
  });

  it("shows page filters, server totals, and date-safe voucher values", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [{ ...baseEntry, payment_method: "bank_transfer" }],
      current_page: 2,
      last_page: 2,
      per_page: 50,
      total: 76,
    });
    renderAt(
      "/accounting/journals?status=draft&page=2&per_page=50&financial_year_id=fy-1&from_date=2026-04-01&to_date=2026-04-30",
    );
    expect(await screen.findByText("Opening journal")).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "Voucher Name" }),
    ).toBeVisible();
    expect(screen.getByText("Opening journal")).toBeVisible();
    expect(screen.getAllByText("Draft").length).toBeGreaterThan(0);
    expect(screen.getByText("02 Apr 2026")).toBeVisible();
    expect(screen.getByText("Bank transfer")).toBeVisible();
    expect(screen.getByText("Page 2 · 1 Voucher")).toBeVisible();
    expect(mocks.list).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({
        status: "draft",
        page: 2,
        per_page: 50,
        financial_year_id: "fy-1",
        from_date: "2026-04-01",
        to_date: "2026-04-30",
      }),
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("link", { name: "Record Voucher" })).toHaveClass(
      "jv-record-voucher",
    );
  });

  it("searches vouchers by name and resets pagination", async () => {
    renderAt("/accounting/journals?status=draft&page=2&per_page=50");
    const search = await screen.findByRole("searchbox", {
      name: "Search journals",
    });
    const filterButton = screen.getByRole("button", { name: "Filter" });
    expect(filterButton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(filterButton);
    expect(screen.queryByLabelText("From date")).not.toBeInTheDocument();
    fireEvent.click(filterButton);
    expect(screen.getByLabelText("From date")).toBeInTheDocument();
    expect(screen.getByText("Financial Year")).toBeVisible();
    expect(screen.getByText("From Date")).toBeVisible();
    expect(screen.getByText("To Date")).toBeVisible();

    search.focus();
    fireEvent.change(search, { target: { value: "April adjustment" } });

    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "company-1",
        expect.objectContaining({
          name: "April adjustment",
          status: "draft",
          page: 1,
          per_page: 50,
        }),
        expect.any(AbortSignal),
      ),
    );
    expect(search).toHaveFocus();
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "name=April+adjustment",
    );
    expect(screen.getByLabelText("Current route")).not.toHaveTextContent(
      "page=2",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Clear journal search" }),
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "company-1",
        expect.objectContaining({
          name: undefined,
          status: "draft",
          page: 1,
          per_page: 50,
        }),
        expect.any(AbortSignal),
      ),
    );
    expect(screen.getByLabelText("Current route")).not.toHaveTextContent(
      "name=",
    );
  });

  it("updates URL-backed filters and page-number pagination", async () => {
    renderAt("/accounting/journals?page=2");
    await screen.findByText("Opening journal");
    fireEvent.click(screen.getByRole("button", { name: "Issued" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "status=posted",
      ),
    );
    expect(screen.getByLabelText("Current route").textContent).not.toContain(
      "page=2",
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "page=2",
      ),
    );
  });

  it("uses issued wording for the posted voucher status", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          ...baseEntry,
          status: "posted",
          document_number: "JV-2026-27-000001",
          posted_at: "2026-04-02T10:00:00.000Z",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    renderAt("/accounting/journals");

    expect(await screen.findAllByText("Issued")).not.toHaveLength(0);
    expect(
      screen.getByRole("columnheader", { name: "Issued At" }),
    ).toBeVisible();
    expect(screen.queryByText("Posted")).not.toBeInTheDocument();
  });

  it("renders posted metadata and applies financial-year and page-size filters", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          ...baseEntry,
          status: "posted",
          document_number: "JV-2026-27-000001",
          posted_at: "2026-04-02T10:00:00.000Z",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    renderAt("/accounting/journals?from_date=2026-04-01&to_date=2026-04-30");
    expect(await screen.findByText("JV-2026-27-000001")).toBeVisible();
    expect(screen.getAllByText("Issued").length).toBeGreaterThan(0);
    expect(screen.getAllByText("02 Apr 2026")).toHaveLength(2);
    expect(screen.getByText("3:30 pm IST")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Filter by financial year"), {
      target: { value: "fy-1" },
    });
    fireEvent.change(screen.getByLabelText("Rows per page"), {
      target: { value: "100" },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "per_page=100",
      ),
    );
    expect(screen.getByLabelText("Current route").textContent).toContain(
      "financial_year_id=fy-1",
    );
  });

  it("opens a row with the keyboard and renders the voucher detail", async () => {
    renderAt("/accounting/journals");
    const row = await screen.findByRole("row", {
      name: "Open draft journal voucher",
    });
    fireEvent.keyDown(row, { key: "x" });
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals",
    );
    fireEvent.keyDown(row, { key: "Enter" });
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("opens a voucher row with Space", async () => {
    renderAt("/accounting/journals");
    const row = await screen.findByRole("row", {
      name: "Open draft journal voucher",
    });
    fireEvent.keyDown(row, { key: " " });
    expect(await screen.findByText("Opening entry")).toBeVisible();
  });

  it("shows an empty state without management actions to view-only users", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 0,
    });
    renderAt("/accounting/journals", ["accounting.view"]);
    expect(await screen.findByText("No journal vouchers found")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Record Voucher" }),
    ).not.toBeInTheDocument();
  });

  it("offers creation from an empty state to managers", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 0,
    });
    renderAt("/accounting/journals");
    expect(await screen.findByText("No journal vouchers found")).toBeVisible();
    expect(
      screen.getAllByRole("link", { name: "Record Voucher" }).length,
    ).toBeGreaterThan(0);
  });

  it("retries a throttled journal list", async () => {
    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Wait before retrying.",
        retryAfterSeconds: 0,
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("Wait before retrying.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Opening journal")).toBeVisible();
  });

  it("shows a countdown before a throttled list can be retried", async () => {
    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(screen.getByText("Retry available in 30 seconds.")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();
  });

  it("normalizes invalid URL pagination and status filters", async () => {
    renderAt("/accounting/journals?status=unknown&page=0&per_page=500");
    await screen.findByText("Opening journal");
    expect(mocks.list).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ status: undefined, page: 1, per_page: 25 }),
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reports failure to load financial-year filter options", async () => {
    mocks.listFinancialYears.mockRejectedValueOnce(
      new ApiError({ status: 503, message: "Financial years unavailable." }),
    );
    renderAt("/accounting/journals");
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText(
        "The service is temporarily unavailable. Please try again shortly.",
      ),
    ).toBeVisible();
    expect(await screen.findByText("Opening journal")).toBeVisible();
  });

  it("fails closed without view permission and surfaces API denial", async () => {
    renderAt("/accounting/journals", []);
    expect(
      await screen.findByText("You cannot view journal vouchers."),
    ).toBeVisible();
    expect(mocks.list).not.toHaveBeenCalled();

    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        message: "The server denied access.",
        requestId: "request-403",
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("The server denied access.")).toBeVisible();
    expect(screen.getByText("Reference: request-403")).toBeVisible();
  });

  it("reports failure to load the journal data source", async () => {
    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
    expect(mocks.list).not.toHaveBeenCalled();
  });
});

describe("journal voucher create and edit", () => {
  it("shows a form skeleton while journal data is loading", () => {
    mocks.getDataSource.mockReturnValue(new Promise(() => { }));
    renderAt("/accounting/journals/new");

    expect(screen.getByText("Loading journal voucher…")).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Loading journal voucher form" }),
    ).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector(".jv-skeleton-field")).toBeInTheDocument();
  });

  it("explains when no open financial year or selectable account is available", async () => {
    mocks.listAccounts.mockResolvedValueOnce({ data: [], capped: false });
    mocks.listOpenFinancialYears.mockResolvedValueOnce([]);
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByRole("heading", { name: "Create journal voucher" }),
    ).toBeVisible();
    expect(screen.queryByText("Save a draft first.")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/The company line is fixed/),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText(/No open financial year is available/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Manage financial years" }),
    ).toHaveAttribute("href", "/admin/financial-years");
    expect(screen.getByRole("button", { name: "Save Draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post Voucher" })).toBeDisabled();
  });

  it("uses the current open year and warns when today's date is outside it", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      {
        ...financialYear,
        id: "fy-future",
        start_date: "2030-04-01T00:00:00.000Z",
        end_date: "2031-03-31T00:00:00.000Z",
      },
    ]);
    renderAt("/accounting/journals/new");
    const yearSelect = await screen.findByLabelText(/^Financial year/);
    expect(yearSelect).toHaveValue("fy-future");
    expect(
      screen.getByText(
        "This date is outside the selected financial year; the server may reject it.",
      ),
    ).toBeVisible();
  });

  it("falls back to the first open year when the date and current year do not match", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      {
        ...financialYear,
        id: "fy-fallback",
        is_current: false,
        start_date: "2030-04-01T00:00:00.000Z",
        end_date: "2031-03-31T00:00:00.000Z",
      },
    ]);
    renderAt("/accounting/journals/new");
    expect(await screen.findByLabelText(/^Financial year/)).toHaveValue(
      "fy-fallback",
    );
  });

  it("fails closed for users without management permission", async () => {
    renderAt("/accounting/journals/new", ["accounting.view"]);
    expect(
      await screen.findByText(
        "You do not have permission to create or edit journal vouchers.",
      ),
    ).toBeVisible();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it("requires party selections when editing existing journal lines", async () => {
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);

    const firstLine = screen.getByLabelText("Party for line 1");
    const secondLine = screen.getByLabelText("Party for line 2");
    expect(
      within(firstLine).queryByRole("group", { name: "Ledger accounts" }),
    ).not.toBeInTheDocument();
    expect(
      within(secondLine).queryByRole("group", { name: "Ledger accounts" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create asset account" }),
    ).not.toBeInTheDocument();

    fireEvent.change(firstLine, {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(secondLine, {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update.mock.calls[0]?.[2].lines).toMatchObject([
      { account_id: "sys-ar", party_id: "party-customer" },
      { account_id: "sys-ar", party_id: "party-customer" },
    ]);
    expect(mocks.createAccount).not.toHaveBeenCalled();
  });

  it("loads active payment methods and saves the selected voucher method", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    const methodSelect = screen.getByLabelText(/^Payment method/);
    expect(methodSelect.querySelectorAll("option")).toHaveLength(3);

    fireEvent.change(methodSelect, { target: { value: "bank_transfer" } });
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[1]).toMatchObject({
      payment_method: "bank_transfer",
    });
  });

  it("uploads a selected supporting document after saving the voucher", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    const file = new File(["voucher"], "supporting.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(screen.getByLabelText(/Attachment/), {
      target: { files: [file] },
    });
    fireEvent.change(await screen.findByLabelText(/^Attachment title/), {
      target: { value: "Supporting schedule" },
    });
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() =>
      expect(mocks.uploadDocument).toHaveBeenCalledWith(
        "company-1",
        "journal-created",
        file,
        "Supporting schedule",
      ),
    );
    expect(
      await screen.findByText("Draft and attachment saved."),
    ).toBeVisible();
  });

  it("loads a saved payment method on the edit form and displays it on the voucher", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      payment_method: "bank_transfer",
    });
    const form = renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    expect(screen.getByLabelText(/^Payment method/)).toHaveValue(
      "bank_transfer",
    );

    form.unmount();
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      payment_method: "bank_transfer",
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    expect(await screen.findByText("Bank transfer")).toBeVisible();
  });

  it("offers only customer and vendor choices on new journal lines", async () => {
    renderAt("/accounting/journals/new");
    await waitFor(() =>
      expect(
        screen
          .getByLabelText("Party for line 2")
          .querySelector('option[value="party-customer:party-customer"]'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Company for line 1")).toHaveValue(
      "company-ledger",
    );
    expect(
      screen
        .getByLabelText("Party for line 2")
        .querySelector('option[value="account:income"]'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create asset account" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Party for line 2"), {
      target: { value: "party-customer:party-customer" },
    });
    await fillBalancedDraft("party-customer:party-customer");
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const input = mocks.create.mock.calls[0]?.[1];
    expect(input.lines[0]).toMatchObject({
      account_id: "company-ledger",
    });
    expect(input.lines[1]).toMatchObject({
      account_id: "sys-ar",
      party_id: "party-customer",
    });
  });

  it("reports failure to load journal sources on the form", async () => {
    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("retries failed journal setup lookups", async () => {
    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError({ status: 503, message: "Account data is unavailable." }),
    );
    renderAt("/accounting/journals/new");
    const retryButton = await screen.findByRole("button", {
      name: "Reload journal setup",
    });
    const accountAlert = retryButton.closest<HTMLElement>('[role="alert"]');
    if (!accountAlert) {
      throw new Error("The account reload control must be inside its alert.");
    }
    expect(
      within(accountAlert).getByText(
        "The service is temporarily unavailable. Please try again shortly.",
      ),
    ).toBeVisible();
    fireEvent.click(retryButton);
    await screen.findByLabelText(/^Narration/);
    expect(mocks.listAccounts).toHaveBeenCalledTimes(2);
  });

  it("creates with POST, then updates the full lines with PUT", async () => {
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(await screen.findByText("Draft saved.")).toBeVisible();
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals/journal-created/edit",
      ),
    );
    expect(mocks.create).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({
        financial_year_id: "fy-1",
        name: "Cash opening",
        narration: "Cash opening journal",
        lines: expect.arrayContaining([
          expect.objectContaining({
            account_id: "company-ledger",
            debit: "0.10",
            credit: "0.00",
          }),
        ]),
      }),
    );
    expect(await screen.findByText("Server totals")).toBeVisible();
    await within(screen.getByLabelText("Party for line 1")).findByRole(
      "option",
      { name: "Acme Customer (Customer)" },
    );
    fireEvent.change(screen.getByLabelText("Party for line 1"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText("Party for line 2"), {
      target: { value: "party-customer:party-customer" },
    });

    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Updated narration" },
    });
    fireEvent.change(screen.getByLabelText(/^Voucher name/), {
      target: { value: "Updated name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const updatePayload = mocks.update.mock.calls[0]?.[2];
    expect(updatePayload).not.toHaveProperty("financial_year_id");
    expect(updatePayload).toMatchObject({
      name: "Updated name",
      narration: "Updated narration",
      lines: [
        { account_id: "sys-ar", party_id: "party-customer" },
        { account_id: "sys-ar", party_id: "party-customer" },
      ],
    });
  });

  it("saves edits before posting an existing draft", async () => {
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    await within(screen.getByLabelText("Party for line 1")).findByRole(
      "option",
      { name: "Acme Customer (Customer)" },
    );
    fireEvent.change(screen.getByLabelText("Party for line 1"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText("Party for line 2"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Updated before posting" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals/journal-1",
      ),
    );
    expect(mocks.post).toHaveBeenCalledWith("company-1", "journal-1");
    expect(mocks.update.mock.calls[0]?.[2]).toMatchObject({
      narration: "Updated before posting",
    });
  });

  it("deletes an existing draft from the edit page", async () => {
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("company-1", "journal-1"),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
  });

  it("respects a cancelled delete confirmation on the edit page", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1/edit",
    );
  });

  it("allows saving an unbalanced draft while keeping Post disabled", async () => {
    renderAt("/accounting/journals/new");
    fireEvent.change(await screen.findByLabelText(/^Voucher name/), {
      target: { value: "Unbalanced draft" },
    });
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unbalanced draft" },
    });
    fireEvent.change(screen.getByLabelText("Party for line 2"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText("Debit for line 1"), {
      target: { value: "20.00" },
    });
    fireEvent.change(screen.getByLabelText("Credit for line 2"), {
      target: { value: "10.00" },
    });
    expect(screen.getByText(/Out of balance by/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Post Voucher" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(await screen.findByText("Draft saved.")).toBeVisible();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("clears the opposite amount only when entering a positive amount", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText("Debit for line 1");
    const debit = screen.getByLabelText("Debit for line 1");
    const credit = screen.getByLabelText("Credit for line 1");
    fireEvent.change(credit, { target: { value: "5.00" } });
    fireEvent.change(debit, { target: { value: "4.00" } });
    expect(credit).toHaveValue("0.00");
    fireEvent.change(credit, { target: { value: "0.00" } });
    expect(debit).toHaveValue("4.00");
  });

  it("validates the narration and focuses an error summary", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Review the highlighted fields before saving this draft.",
    );
    expect(screen.getAllByText("Enter a narration.").length).toBeGreaterThan(0);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("saves changed values before posting and locks a 202 approval result", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        id: "approval-1",
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-created",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "Posting assigns a voucher number, records the entry in the ledger and locks it. Issued vouchers cannot be edited or deleted.",
    );
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith("company-1", "journal-created");
    expect(
      screen.getByText(
        "This voucher remains a draft. Nothing is posted until an approver approves it. Editing, posting, and deletion are disabled while this request is pending.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post Voucher" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("approval-1")).toBeVisible();
  });

  it("shows approval metadata without inventing an absent request ID", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-created",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(screen.getByText("journal.post")).toBeVisible();
    expect(screen.getByText("journal-created")).toBeVisible();
    expect(screen.queryByText(/^Reference: /)).not.toBeInTheDocument();
  });

  it("does not save or post when the posting confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it.each(["network", "timeout"] as const)(
    "shows a duplicate-risk warning after a %s failure without retrying",
    async (kind) => {
      mocks.create.mockRejectedValueOnce(
        new ApiError({
          kind,
          message: kind === "network" ? "offline" : "request timed out",
        }),
      );
      renderAt("/accounting/journals/new");
      await fillBalancedDraft();
      fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
      expect(
        await screen.findByText(
          "The draft may have been created. Check the draft list before saving again.",
        ),
      ).toBeVisible();
      expect(
        screen.getByRole("link", { name: "Check the draft list" }),
      ).toBeVisible();
      expect(mocks.create).toHaveBeenCalledTimes(1);
    },
  );

  it("maps dotted server validation keys to the account row", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        message: "The account is unavailable.",
        errors: {
          "lines.0.account_id": ["Select an active account."],
        },
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(
      (
        await screen.findAllByText(
          "Review the company or party selection for this line.",
        )
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.getByLabelText("Company for line 1")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("preserves the form and shows a plain-text conflict after saving", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "The financial year is closed.",
        requestId: "request-409",
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(
      await screen.findByText("The financial year is closed."),
    ).toBeVisible();
    expect(screen.getByText("Reference: request-409")).toBeVisible();
    expect(screen.getByLabelText(/^Narration/)).toHaveValue(
      "Cash opening journal",
    );
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("shows a Retry-After countdown for throttled writes", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save Draft" })).toBeDisabled();
  });

  it("confirms internal navigation when the draft is dirty", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unsaved change" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Journal vouchers" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "You have unsaved changes. Leave this page?",
    );
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/new",
    );
  });

  it("returns a clean new draft to the voucher list on cancel", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it("keeps a dirty edit open when its cancel confirmation is declined", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText("Party for line 1"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText("Party for line 2"), {
      target: { value: "party-customer:party-customer" },
    });
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unsaved edit" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "You have unsaved changes. Leave this page?",
    );
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1/edit",
    );
  });

  it("shows a read-only state for a posted voucher's edit URL", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      document_number: "JV-POSTED-1",
    });
    renderAt("/accounting/journals/journal-1/edit");
    expect(
      await screen.findByText("This voucher is issued and cannot be edited."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "View voucher" })).toHaveAttribute(
      "href",
      "/accounting/journals/journal-1",
    );
  });

  it("prevents adding or duplicating lines when an existing voucher has 100", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      lines: Array.from({ length: 100 }, (_, index) => ({
        ...baseEntry.lines[index % 2]!,
        id: `line-${index + 1}`,
        line_number: index + 1,
      })),
    });
    renderAt("/accounting/journals/journal-1/edit");
    const addLine = await screen.findByRole("button", { name: "Add line" });
    expect(addLine).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Duplicate line 100" }),
    ).toBeDisabled();
  }, 20_000);

  it("shows a not-found state for a missing edit voucher", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({
        status: 404,
        message: "The voucher could not be found.",
        requestId: "request-missing",
      }),
    );
    renderAt("/accounting/journals/missing/edit");
    expect(
      await screen.findByText("The voucher could not be found."),
    ).toBeVisible();
    expect(screen.getByText("Reference: request-missing")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to journal vouchers" }),
    ).toHaveAttribute("href", "/accounting/journals");
  });

  it("shows a setup warning and supports adding, duplicating, and removing lines", async () => {
    mocks.listAccounts.mockResolvedValueOnce({ data: accounts, capped: true });
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByText(/Some journal setup records may be unavailable/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(screen.getByLabelText("Party for line 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate line 3" }));
    expect(screen.getByLabelText("Party for line 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove line 4" }));
    expect(screen.queryByLabelText("Party for line 4")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove line 3" }));
    expect(
      screen.getByRole("button", { name: "Remove line 1" }),
    ).toBeDisabled();
  });
});

describe("journal voucher details", () => {
  it("redirects receipt-generated journals to the receipt record", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      source_type: "payment",
      source_id: "receipt-1",
    });
    mocks.getPayment.mockResolvedValueOnce({ direction: "receipt" });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    expect(await screen.findByText("/money/receipts/receipt-1")).toBeVisible();
    expect(screen.queryByText("Opening entry")).not.toBeInTheDocument();
  });

  it("shows a detail skeleton while a voucher is loading", () => {
    mocks.getDataSource.mockReturnValue(new Promise(() => { }));
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    expect(screen.getByText("Loading journal voucher…")).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Loading journal voucher detail" }),
    ).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector(".jv-skeleton-line")).toBeInTheDocument();
  });

  it("shows the linked party instead of its account label", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      lines: baseEntry.lines.map((line, index) =>
        index === 1
          ? {
            ...line,
            account: accounts[4],
            party_id: "party-vendor-1",
            party: {
              id: "party-vendor-1",
              display_name: "C.B.S Enterprises",
              type: "vendor",
            },
            display_account_name: "C.B.S Enterprises",
          }
          : line,
      ),
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    expect(await screen.findByText("C.B.S Enterprises")).toBeVisible();
    expect(screen.queryByText("Trade payables")).not.toBeInTheDocument();
    expect(screen.queryByText("SYS-AP")).not.toBeInTheDocument();
  });

  it("shows uploaded attachments but hides generated PDFs from supporting documents", async () => {
    mocks.listDocuments.mockResolvedValueOnce([
      {
        id: "document-1",
        title: "Supporting schedule",
        file_name: "schedule.pdf",
      },
      {
        id: "document-2",
        title: "Journal Voucher PDF JV/26-27/0019",
        file_name: "JV-2026-27-0019.pdf",
      },
      {
        id: "document-3",
        title: "Invoice PDF INV/26-27/0042",
        file_name: "INV-2026-27-0042.pdf",
      },
      {
        id: "document-4",
        title: "Receipt PDF RCPT/26-27/0012",
        file_name: "RCPT-2026-27-0012.pdf",
      },
    ]);
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    expect(await screen.findByText("Supporting schedule")).toBeVisible();
    expect(
      screen.queryByText("Journal Voucher PDF JV/26-27/0019"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Invoice PDF INV/26-27/0042"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Receipt PDF RCPT/26-27/0012"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Add supporting documents"),
    ).not.toBeInTheDocument();
    expect(mocks.listDocuments).toHaveBeenCalledWith(
      "company-1",
      "journal-1",
      expect.any(AbortSignal),
    );
  });

  it("uploads multiple attachments individually and offers camera capture", async () => {
    renderAt("/accounting/journals/journal-1", [
      "accounting.view",
      "accounting.manage",
      "sales.manage",
    ]);
    await screen.findByRole("heading", { name: "Supporting documents" });
    const cameraInput = screen.getByLabelText("Take supporting document photo");
    expect(cameraInput).toHaveAttribute("capture", "environment");
    expect(cameraInput).toHaveAttribute("accept", "image/jpeg,image/png");

    const files = [
      new File(["pdf"], "supporting.pdf", { type: "application/pdf" }),
      new File(["image"], "supporting.png", { type: "image/png" }),
    ];
    fireEvent.change(screen.getByLabelText("Add supporting documents"), {
      target: { files },
    });

    expect(await screen.findByText("2 documents uploaded.")).toBeVisible();
    expect(mocks.uploadDocument).toHaveBeenNthCalledWith(
      1,
      "company-1",
      "journal-1",
      files[0],
    );
    expect(mocks.uploadDocument).toHaveBeenNthCalledWith(
      2,
      "company-1",
      "journal-1",
      files[1],
    );
    expect(mocks.uploadDocument.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.uploadDocument.mock.invocationCallOrder[1]!,
    );
  });

  it("explains the backend delete permission limitation to accounting-only users", async () => {
    mocks.listDocuments.mockResolvedValueOnce([
      {
        id: "document-accounting-only",
        title: "Existing evidence",
        file_name: "evidence.pdf",
      },
    ]);
    renderAt("/accounting/journals/journal-1", [
      "accounting.view",
      "accounting.manage",
    ]);

    expect(await screen.findByText("Existing evidence")).toBeVisible();
    expect(
      document.querySelector(".jv-document-permission-note"),
    ).toHaveTextContent("sales.manage");
    expect(screen.getByLabelText("Add supporting documents")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("reports when a replacement uploads but deleting the old attachment fails", async () => {
    const original = {
      id: "document-original",
      title: "Original schedule",
      file_name: "original.pdf",
    };
    const replacement = {
      id: "document-replacement",
      title: "Revised schedule",
      file_name: "replacement.pdf",
    };
    mocks.listDocuments
      .mockResolvedValueOnce([original])
      .mockResolvedValueOnce([original, replacement]);
    mocks.deleteDocument.mockRejectedValueOnce(
      new ApiError({ status: 403, message: "You do not have permission." }),
    );
    renderAt("/accounting/journals/journal-1", [
      "accounting.view",
      "accounting.manage",
      "sales.manage",
    ]);
    await screen.findByRole("heading", { name: "Supporting documents" });

    const row = (await screen.findByText("Original schedule")).closest("li");
    expect(row).not.toBeNull();
    fireEvent.click(within(row!).getByRole("button", { name: "Edit" }));
    fireEvent.change(
      within(row!).getByLabelText("Replacement file for Original schedule"),
      {
        target: {
          files: [
            new File(["replacement"], "replacement.pdf", {
              type: "application/pdf",
            }),
          ],
        },
      },
    );
    fireEvent.change(within(row!).getByLabelText("Document title"), {
      target: { value: "Revised schedule" },
    });
    fireEvent.click(
      within(row!).getByRole("button", { name: "Replace attachment" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "replacement was uploaded, but the existing attachment could not be deleted",
    );
    expect(alert).toHaveTextContent("Both files may now be attached.");
    expect(mocks.uploadDocument).toHaveBeenCalledWith(
      "company-1",
      "journal-1",
      expect.any(File),
      "Revised schedule",
    );
    expect(mocks.deleteDocument).toHaveBeenCalledWith(
      "company-1",
      "document-original",
    );
    expect(await screen.findByText("Revised schedule")).toBeVisible();
    expect(screen.getByText("Original schedule")).toBeVisible();
  });

  it("deletes an existing attachment after confirmation", async () => {
    mocks.listDocuments
      .mockResolvedValueOnce([
        {
          id: "document-delete",
          title: "Old evidence",
          file_name: "old.pdf",
        },
      ])
      .mockResolvedValueOnce([]);
    renderAt("/accounting/journals/journal-1", [
      "accounting.view",
      "accounting.manage",
      "sales.manage",
    ]);
    await screen.findByRole("heading", { name: "Supporting documents" });

    const row = (await screen.findByText("Old evidence")).closest("li");
    expect(row).not.toBeNull();
    fireEvent.click(within(row!).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText("Supporting document deleted."),
    ).toBeVisible();
    expect(mocks.deleteDocument).toHaveBeenCalledWith(
      "company-1",
      "document-delete",
    );
    expect(window.confirm).toHaveBeenCalledWith(
      'Delete "Old evidence"? This removes the attachment from the journal voucher.',
    );
  });

  it("previews supporting image documents and releases the preview URL on close", async () => {
    const createObjectUrl = vi.fn(() => "blob:journal-preview");
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal("URL", {
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    mocks.listDocuments.mockResolvedValueOnce([
      {
        id: "document-image",
        title: "Bill image",
        file_name: "bill.png",
        mime_type: "image/png",
        size: 1024,
      },
    ]);
    mocks.downloadSavedDocument.mockResolvedValueOnce(
      new Blob(["image-data"], { type: "image/png" }),
    );
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    expect(await screen.findByText("1 attachment")).toBeVisible();
    expect(screen.getByText("1 KB")).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "View" }));

    const preview = await screen.findByRole("dialog", {
      name: "Bill image",
    });
    expect(
      within(preview).getByRole("img", { name: "Preview of bill.png" }),
    ).toHaveAttribute("src", "blob:journal-preview");
    expect(mocks.downloadSavedDocument).toHaveBeenCalledWith(
      "company-1",
      "document-image",
    );

    fireEvent.click(
      within(preview).getByRole("button", { name: "Close document preview" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:journal-preview");
  });

  it("downloads and uploads a journal PDF", async () => {
    mocks.getParty.mockResolvedValue({
      id: "party-vendor-1",
      type: "vendor",
      display_name: "C.B.S Enterprises",
      legal_name: "C.B.S Enterprises Private Limited",
      gstin: "27ABCDE1234F1Z5",
      phone: "+91 22 1234 5678",
      email: "accounts@example.test",
      state_code: "MH",
      is_active: true,
      addresses: [
        {
          type: "billing",
          name: "Accounts",
          address_line1: "12 Supplier Road",
          address_line2: "Floor 2",
          city: "Mumbai",
          state_code: "MH",
          postal_code: "400001",
          country: "India",
        },
      ],
    });
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      document_number: "JV-2026-27-000001",
      lines: [
        baseEntry.lines[0],
        {
          ...baseEntry.lines[1],
          account_id: accounts[4].id,
          party_id: "party-vendor-1",
          account: accounts[4],
          party: {
            id: "party-vendor-1",
            display_name: "C.B.S Enterprises",
            type: "vendor",
          },
        },
      ],
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Download PDF" }),
    );

    await waitFor(() => expect(mocks.uploadGeneratedPdf).toHaveBeenCalled());
    expect(mocks.generatePdfBlob).toHaveBeenCalledWith(
      expect.stringContaining("JOURNAL VOUCHER"),
    );
    expect(mocks.generatePdfBlob).toHaveBeenCalledWith(
      expect.stringContaining("Centrica One Finance Limited"),
    );
    expect(mocks.generatePdfBlob).toHaveBeenCalledWith(
      expect.stringContaining("27ABCDE1234F1Z5"),
    );
    expect(mocks.getParty).toHaveBeenCalledWith("company-1", "party-vendor-1");
    const [voucherHtml] = mocks.generatePdfBlob.mock.calls[0] as [string];
    expect(voucherHtml).toContain("Voucher Name");
    expect(voucherHtml).toContain("Opening journal");
    expect(voucherHtml).toContain("C.B.S Enterprises Private Limited");
    expect(voucherHtml).toContain("accounts@example.test");
    expect(voucherHtml).toContain("+91 22 1234 5678");
    expect(voucherHtml).toContain("12 Supplier Road");
    expect(voucherHtml).toContain("Floor 2");
    expect(voucherHtml).toContain("Mumbai");
    expect(mocks.downloadGeneratedPdf).not.toHaveBeenCalled();
    expect(mocks.printHtmlDocument).toHaveBeenCalledWith(voucherHtml);
    expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
      "company-1",
      expect.any(Blob),
      "JV-2026-27-000001.pdf",
      "journal_voucher",
      "journal-1",
    );
    expect(
      await screen.findByText(
        "PDF uploaded; no email was sent because no recipient is available",
      ),
    ).toBeVisible();
    expect(
      screen
        .getByRole("heading", { name: "Supporting documents" })
        .closest("section")
        ?.querySelector("ul"),
    ).not.toBeInTheDocument();
  });

  it("prints posted vouchers and hides draft actions from view-only users", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      document_number: "JV-2026-27-000001",
      posted_by: "user-1",
      posted_at: "2026-04-02T10:00:00.000Z",
      poster: { name: "Finance user" },
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    expect(
      (await screen.findAllByText("JV-2026-27-000001")).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText("Amounts are as recorded by the server."),
    ).toBeVisible();
    expect(screen.queryByText("Prepared by")).not.toBeInTheDocument();
    expect(screen.queryByText("Authorized signature")).not.toBeInTheDocument();
    expect(
      screen
        .getByRole("heading", { name: "Supporting documents" })
        .closest("section"),
    ).toHaveClass("jv-no-print");
    expect(
      screen
        .getByText("Amounts are as recorded by the server.")
        .closest("article")
        ?.querySelector(".jv-print-issued"),
    ).toHaveTextContent("Issued");
    expect(screen.getByText("Powered by")).toBeInTheDocument();
    expect(screen.getByAltText("Centrica One")).toHaveAttribute(
      "src",
      "/centrica-one-logo.png",
    );
    expect(
      (await screen.findAllByText("Centrica One Finance Limited")).length,
    ).toBeGreaterThan(1);
    expect(
      screen.getByText("12 Finance Street, MH 400001"),
    ).toBeInTheDocument();
    expect(screen.getByText("27ABCDE1234F1Z5")).toBeInTheDocument();
    expect(screen.getByText("Issued by")).toBeInTheDocument();
    expect(screen.getByText("Issued at")).toBeInTheDocument();
    expect(screen.queryByText("Posted by")).not.toBeInTheDocument();
    expect(screen.queryByText("Posted at")).not.toBeInTheDocument();
    const printButton = await screen.findByRole("button", {
      name: "Print voucher",
    });
    expect(printButton).toBeVisible();
    expect(printButton).toBeEnabled();
    expect(
      screen.queryByRole("link", { name: "Edit draft" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Post Voucher" }),
    ).not.toBeInTheDocument();
    fireEvent.click(printButton);
    await waitFor(() =>
      expect(mocks.printHtmlDocument).toHaveBeenCalledWith(
        expect.stringContaining("JV-2026-27-000001"),
      ),
    );
    expect(mocks.generatePdfBlob).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
  });

  it("returns from an individual voucher to the journal list", async () => {
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    const breadcrumb = await screen.findByRole("navigation", {
      name: "Breadcrumb",
    });
    fireEvent.click(
      within(breadcrumb).getByRole("link", { name: "Journal vouchers" }),
    );

    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/accounting/journals",
    );
  });

  it("posts and deletes only draft vouchers for managers", async () => {
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(screen.getByRole("link", { name: "Edit draft" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    await waitFor(() =>
      expect(screen.getAllByText("JV-2026-27-000001").length).toBeGreaterThan(
        0,
      ),
    );
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("link", { name: "Edit draft" }),
    ).not.toBeInTheDocument();
  });

  it("confirms draft deletion and returns to the list", async () => {
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("company-1", "journal-1"),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
  });

  it("keeps a draft detail visible when posting conflicts with a locked period", async () => {
    mocks.post.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "This period is locked.",
        requestId: "request-locked",
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(await screen.findByText("This period is locked.")).toBeVisible();
    expect(screen.getByText("Reference: request-locked")).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("does not post when the detail confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("honors Retry-After when detail posting is throttled", async () => {
    mocks.post.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Post Voucher" }),
    ).not.toBeInTheDocument();
  });

  it("locks a detail voucher while its post approval is pending", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        id: "approval-detail",
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-1",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post Voucher" }));
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(screen.getByText("approval-detail")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Post Voucher" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
  });

  it("retries a throttled detail load", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Wait before retrying.",
        retryAfterSeconds: 0,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText("Wait before retrying.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("keeps a detail open and shows an error when draft deletion fails", async () => {
    mocks.deleteDraft.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "This voucher is no longer a draft.",
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(
      await screen.findByText("This voucher is no longer a draft."),
    ).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("respects a cancelled detail deletion", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("honors Retry-After when detail deletion is throttled", async () => {
    mocks.deleteDraft.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
  });

  it("renders fallback values for sparse server voucher details", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      financial_year: undefined,
      reference: null,
      created_by: null,
      created_at: null,
      creator: undefined,
      lines: [
        {
          account_id: "missing-account",
          description: null,
          debit: "1.00",
          credit: "0.00",
        },
        {
          account_id: "another-missing-account",
          description: "",
          debit: "0.00",
          credit: "1.00",
        },
      ],
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    await screen.findByText("Opening entry");
    expect(screen.queryByText("No party linked")).not.toBeInTheDocument();
    expect(
      screen.queryByText("another-missing-account"),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("Prepared by")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Received / reviewed by"),
    ).not.toBeInTheDocument();
  });

  it.each([
    [403, "The server denied this voucher."],
    [404, "The voucher could not be found."],
  ])("shows an explicit detail error for HTTP %i", async (status, message) => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({ status: status as number, message: message as string }),
    );
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText(message as string)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to vouchers" }),
    ).toBeVisible();
  });

  it("fails closed without view permission and reports detail source errors", async () => {
    renderAt("/accounting/journals/journal-1", []);
    expect(
      await screen.findByText(
        "You do not have permission to view journal vouchers.",
      ),
    ).toBeVisible();
    expect(mocks.get).not.toHaveBeenCalled();

    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals/journal-1");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
  });

  it("keeps posting disabled when server totals are not balanced", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      total_credit: "99.99",
    });
    renderAt("/accounting/journals/journal-1");
    expect(
      await screen.findByText(
        "This saved draft is not balanced. Edit the voucher before posting.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Post Voucher" })).toBeDisabled();
  });

  it("shows a non-retriable server detail error without a back action", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({ status: 500, message: "Journal service failed." }),
    );
    renderAt("/accounting/journals/journal-1");
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText(
        "The service is temporarily unavailable. Please try again shortly.",
      ),
    ).toBeVisible();
    expect(
      within(alert).queryByRole("link", { name: "Back to vouchers" }),
    ).not.toBeInTheDocument();
  });
});
