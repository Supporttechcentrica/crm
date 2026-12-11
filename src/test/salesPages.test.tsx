import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import type { Permission } from "../shared/permissions";
import { formatIndianRupees } from "../shared/lib/money";
import {
  SalesBuilderPage,
  SalesDetailPage,
  SalesListPage,
} from "../features/sales/SalesPages";
import {
  salesDocumentUpdatedEventName,
  type SalesDocument,
} from "../features/sales/salesDataSource";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  previewTcs: vi.fn(),
  previewTds: vi.fn(),
  update: vi.fn(),
  deleteDraft: vi.fn(),
  issue: vi.fn(),
  convert: vi.fn(),
  cancel: vi.fn(),
  listOpenFinancialYears: vi.fn(),
  listFinancialYears: vi.fn(),
  listWarehouses: vi.fn(),
  listProducts: vi.fn(),
  listVariants: vi.fn(),
  downloadPdf: vi.fn(),
  shares: vi.fn(),
  email: vi.fn(),
  whatsapp: vi.fn(),
  partyList: vi.fn(),
  partyGet: vi.fn(),
  partyCreate: vi.fn(),
  outstanding: vi.fn(),
  states: vi.fn(),
  listTaxRates: vi.fn(),
  sellerSettings: vi.fn(),
  generatePdfBlob: vi.fn(),
  downloadGeneratedPdf: vi.fn(),
  printHtmlDocument: vi.fn(),
  uploadGeneratedPdf: vi.fn(),
  keyCounter: 0,
}));

vi.mock("../shared/api/httpClient", async () => {
  const actual = await vi.importActual<
    typeof import("../shared/api/httpClient")
  >("../shared/api/httpClient");
  return { ...actual, apiRequest: mocks.sellerSettings };
});

vi.mock("../features/sales/salesDataSource", async () => {
  const actual = await vi.importActual<
    typeof import("../features/sales/salesDataSource")
  >("../features/sales/salesDataSource");
  return {
    ...actual,
    getSalesDataSource: vi.fn(async () => ({
      list: mocks.list,
      get: mocks.get,
      create: mocks.create,
      previewTcs: mocks.previewTcs,
      previewTds: mocks.previewTds,
      update: mocks.update,
      deleteDraft: mocks.deleteDraft,
      issue: mocks.issue,
      convert: mocks.convert,
      cancel: mocks.cancel,
      listOpenFinancialYears: mocks.listOpenFinancialYears,
      listWarehouses: mocks.listWarehouses,
      listVariants: mocks.listVariants,
      downloadPdf: mocks.downloadPdf,
      shares: mocks.shares,
      email: mocks.email,
      whatsapp: mocks.whatsapp,
    })),
    newIdempotencyKey: vi.fn(() => `key000000${++mocks.keyCounter}`),
  };
});

vi.mock("../features/admin/financialYearsDataSource", () => ({
  getFinancialYearsDataSource: vi.fn(async () => ({
    list: mocks.listFinancialYears,
  })),
}));

it("surfaces party lookup failures in the builder", async () => {
  mocks.partyList.mockRejectedValueOnce(new Error("Party service unavailable"));
  renderBuilder();
  expect(await screen.findByText("Party service unavailable")).toBeVisible();
});

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: vi.fn(async () => ({
    list: mocks.partyList,
    get: mocks.partyGet,
    create: mocks.partyCreate,
  })),
  getStates: mocks.states,
}));

vi.mock("../features/masters/productDataSource", () => ({
  getProductDataSource: vi.fn(async () => ({
    list: mocks.listProducts,
  })),
}));

vi.mock("../features/masters/referenceDataSource", () => ({
  getReferenceDataSource: vi.fn(async () => ({
    listTaxRates: mocks.listTaxRates,
  })),
}));

vi.mock("../features/payments/paymentDataSource", async () => {
  const actual = await vi.importActual<
    typeof import("../features/payments/paymentDataSource")
  >("../features/payments/paymentDataSource");
  return {
    ...actual,
    getPaymentDataSource: vi.fn(async () => ({
      outstanding: mocks.outstanding,
    })),
  };
});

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
  uploadGeneratedPdf: mocks.uploadGeneratedPdf,
}));

vi.mock("../features/payments/ReceiptsPages", () => ({
  ReceiptFormPage: ({
    initialPartyId,
    initialInvoiceId,
    initialAmount,
    onCancel,
  }: {
    initialPartyId?: string;
    initialInvoiceId?: string;
    initialAmount?: string;
    onCancel?: () => void;
  }) => (
    <div aria-label="Receipt form">
      <span>{initialPartyId}</span>
      <span>{initialInvoiceId}</span>
      <span>{initialAmount}</span>
      <button type="button" onClick={onCancel}>
        Cancel receipt
      </button>
    </div>
  ),
}));

vi.mock("../features/sales/SavedPdfDocuments", () => ({
  SavedPdfDocuments: () => <section>Saved PDFs</section>,
}));

const issuedDocument: SalesDocument = {
  id: "doc-1",
  document_type: "sales_invoice",
  status: "issued",
  document_number: "SI-2026-27-000001",
  document_date: "2026-11-23",
  due_date: "2026-12-23",
  party_id: "party-1",
  party: { id: "party-1", display_name: "Sample customer" },
  place_of_supply: "27",
  supply_category: "domestic",
  financial_year_id: "fy-1",
  lines: [],
  totals: { subtotal: "1000.00", tax_total: "180.00", grand_total: "1180.00" },
};

const unpaidIssuedInvoice: SalesDocument = {
  ...issuedDocument,
  paid_amount: "0.00",
  balance: "1180.00",
};

const invoiceWithLines: SalesDocument = {
  ...issuedDocument,
  lines: [
    {
      id: "line-1",
      variant_id: "v-1",
      variant: { id: "v-1", name: "Consulting", tracking_mode: "none" },
      description: "Consulting hours",
      quantity: "2.000",
      unit_price: "500.00",
      discount_percent: "0.00",
      hsn_sac_code: "998313",
      taxable_value: "1000.00",
      cgst_amount: "90.00",
      sgst_amount: "90.00",
      igst_amount: "0.00",
      cess_amount: "0.00",
      line_total: "1180.00",
    },
  ],
};

const draftDocument: SalesDocument = {
  ...issuedDocument,
  status: "draft",
  document_number: null,
};
const previousCreateObjectURL = Object.getOwnPropertyDescriptor(
  URL,
  "createObjectURL",
);
const previousRevokeObjectURL = Object.getOwnPropertyDescriptor(
  URL,
  "revokeObjectURL",
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (previousCreateObjectURL)
    Object.defineProperty(URL, "createObjectURL", previousCreateObjectURL);
  else delete (URL as Partial<typeof URL>).createObjectURL;
  if (previousRevokeObjectURL)
    Object.defineProperty(URL, "revokeObjectURL", previousRevokeObjectURL);
  else delete (URL as Partial<typeof URL>).revokeObjectURL;
});

function LocationOutput() {
  const location = useLocation();
  return (
    <output aria-label="Current route">
      {location.pathname}
      {location.search}
    </output>
  );
}

function renderSales(
  initialEntry: string,
  page: ReactNode,
  companyId = "C-1",
  builderPermissions: Permission[] = ["sales.manage"],
  role: string | null = null,
  listPermissions: Permission[] = ["sales.view", "sales.manage"],
  detailPermissions: Permission[] = [
    "sales.view",
    "sales.manage",
    "output.view",
  ],
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationOutput />
      <Routes>
        <Route
          path="/invoices"
          element={
            <SalesListPage
              permissions={listPermissions}
              companyId={companyId}
              role={role}
            />
          }
        />
        <Route
          path="/invoices/new"
          element={
            <SalesBuilderPage
              permissions={builderPermissions}
              companyId={companyId}
              role={role}
            />
          }
        />
        <Route
          path="/invoices/:id/edit"
          element={
            <SalesBuilderPage
              permissions={builderPermissions}
              companyId={companyId}
              role={role}
            />
          }
        />
        <Route
          path="/invoices/:id"
          element={
            <SalesDetailPage
              permissions={detailPermissions}
              companyId={companyId}
              role={role}
            />
          }
        />
      </Routes>
      {page}
    </MemoryRouter>,
  );
}

function renderBuilder(
  initialEntry = "/invoices/new?type=sales_invoice",
  companyId = "C-1",
  permissions: Permission[] = ["sales.manage"],
) {
  return renderSales(initialEntry, null, companyId, permissions);
}

function confirmInvoiceIssue() {
  const dialog = screen.getByRole("dialog", { name: "Issue this invoice?" });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Issue Invoice" }),
  );
}

async function fillInvoiceLineDetails() {
  await screen.findByLabelText("Item name");
  await fillInvoiceDueDate();
  fireEvent.change(screen.getByLabelText("Item name"), {
    target: { value: "Notebook product" },
  });
  fireEvent.change(screen.getByLabelText("HSN/SAC code"), {
    target: { value: "482010" },
  });
  await screen.findByRole("option", { name: "GST 18% (18%)" });
  fireEvent.change(screen.getByLabelText("Tax rate"), {
    target: { value: "gst-1" },
  });
}

async function fillInvoiceDueDate() {
  fireEvent.change(await screen.findByLabelText("Due date"), {
    target: { value: "2999-01-01" },
  });
}

beforeEach(() => {
  [
    mocks.list,
    mocks.get,
    mocks.create,
    mocks.previewTcs,
    mocks.previewTds,
    mocks.update,
    mocks.deleteDraft,
    mocks.issue,
    mocks.convert,
    mocks.cancel,
    mocks.listOpenFinancialYears,
    mocks.listFinancialYears,
    mocks.listWarehouses,
    mocks.listProducts,
    mocks.listVariants,
    mocks.downloadPdf,
    mocks.shares,
    mocks.email,
    mocks.whatsapp,
    mocks.partyList,
    mocks.partyGet,
    mocks.partyCreate,
    mocks.outstanding,
    mocks.states,
    mocks.listTaxRates,
    mocks.sellerSettings,
    mocks.generatePdfBlob,
    mocks.downloadGeneratedPdf,
    mocks.printHtmlDocument,
    mocks.uploadGeneratedPdf,
  ].forEach((mock) => mock.mockReset());
  mocks.keyCounter = 0;
  mocks.list.mockResolvedValue({
    data: [issuedDocument],
    next_cursor: "cursor-2",
    prev_cursor: null,
  });
  mocks.get.mockResolvedValue(issuedDocument);
  mocks.listFinancialYears.mockResolvedValue([{ id: "fy-1", name: "2026-27" }]);
  mocks.shares.mockResolvedValue({
    data: [],
    next_cursor: null,
    prev_cursor: null,
  });
  mocks.email.mockResolvedValue({
    id: "share-1",
    channel: "email",
    status: "queued",
  });
  mocks.whatsapp.mockResolvedValue({
    url: "https://wa.me/919999999999",
  });
  mocks.sellerSettings.mockResolvedValue({ data: {} });
  mocks.partyGet.mockResolvedValue({
    id: "party-1",
    display_name: "Sample customer",
    addresses: [
      {
        type: "billing",
        address_line1: "12 Business Street",
        city: "Mumbai",
        state_code: "27",
        postal_code: "400001",
      },
    ],
  });
  mocks.outstanding.mockResolvedValue({
    data: [],
    next_cursor: null,
    prev_cursor: null,
  });
  mocks.states.mockResolvedValue([{ code: "27", name: "Maharashtra" }]);
  mocks.create.mockImplementation(
    async (
      _company: string,
      input: { document_type: string; lines: unknown[] },
    ) => ({
      ...draftDocument,
      document_type: input.document_type,
      lines: input.lines,
      totals: {
        subtotal: "50.00",
        discount_total: "0.00",
        taxable_value: "50.00",
        grand_total: "59.00",
      },
    }),
  );
  mocks.previewTds.mockImplementation(
    async (_company: string, input: { tds_rate_id: string }) => ({
      tds_rate_id: input.tds_rate_id,
      tds_base_amount: "1000.00",
      tds_total: "20.00",
      grand_total: "980.00",
    }),
  );
  mocks.previewTcs.mockResolvedValue({
    tcs_apply_on: "net",
    tcs_base_amount: "1000.00",
    tcs_total: "20.00",
    grand_total: "1020.00",
    balance: "1020.00",
  });
  mocks.update.mockResolvedValue(draftDocument);
  mocks.deleteDraft.mockResolvedValue(undefined);
  mocks.issue.mockResolvedValue(issuedDocument);
  mocks.convert.mockResolvedValue(draftDocument);
  mocks.cancel.mockResolvedValue(issuedDocument);
  mocks.listOpenFinancialYears.mockResolvedValue([
    { id: "fy-1", name: "2026-27", status: "open" },
  ]);
  mocks.listWarehouses.mockResolvedValue([
    { id: "wh-1", name: "Main warehouse", is_active: true },
  ]);
  mocks.listTaxRates.mockResolvedValue({
    data: [
      {
        id: "gst-1",
        name: "GST 18%",
        type: "gst",
        rate: "18",
        is_active: true,
      },
      {
        id: "cess-1",
        name: "Cess 1%",
        type: "cess",
        rate: "1",
        is_active: true,
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 2,
  });
  mocks.listProducts.mockResolvedValue({
    data: [
      {
        id: "product-id-1",
        type: "product",
        name: "Notebook product",
        sku: "NB-P",
        unit_id: "unit-1",
        hsn_sac_code_id: "hsn-1",
        hsnSacCode: { id: "hsn-1", code: "482010", type: "hsn" },
        tax_rate_id: "gst-1",
        tracking_mode: "none",
        is_active: true,
      },
      {
        id: "service-id-1",
        type: "service",
        name: "Consulting service",
        sku: "SVC-P",
        unit_id: "unit-1",
        hsn_sac_code_id: "sac-1",
        hsnSacCode: { id: "sac-1", code: "998313", type: "sac" },
        tax_rate_id: null,
        tracking_mode: "none",
        is_active: true,
      },
      {
        id: "tracked-product-id",
        type: "product",
        name: "Tracked product",
        sku: "TR-P",
        unit_id: "unit-1",
        hsn_sac_code_id: "hsn-1",
        hsnSacCode: { id: "hsn-1", code: "482010", type: "hsn" },
        tax_rate_id: "gst-1",
        tracking_mode: "batch",
        is_active: true,
      },
      {
        id: "serial-product-id",
        type: "product",
        name: "Serial product",
        sku: "SR-P",
        unit_id: "unit-1",
        hsn_sac_code_id: "hsn-1",
        hsnSacCode: { id: "hsn-1", code: "482010", type: "hsn" },
        tax_rate_id: "gst-1",
        tracking_mode: "serial",
        is_active: true,
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 4,
  });
  mocks.listVariants.mockImplementation(
    async (_companyId: string, productId: string) => {
      void _companyId;
      const byProduct: Record<string, Array<Record<string, unknown>>> = {
        "product-id-1": [
          { id: "product-1", name: "Notebook", sku: "NB-1", is_active: true },
        ],
        "service-id-1": [
          {
            id: "service-1",
            name: "Consulting",
            sku: "SVC-1",
            is_active: true,
          },
        ],
        "tracked-product-id": [
          {
            id: "tracked-1",
            name: "Tracked item",
            sku: "TR-1",
            is_active: true,
          },
        ],
        "serial-product-id": [
          {
            id: "serial-1",
            name: "Serialized item",
            sku: "SR-1",
            is_active: true,
          },
        ],
      };
      return byProduct[productId] ?? [];
    },
  );
  mocks.downloadPdf.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  mocks.generatePdfBlob.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  mocks.printHtmlDocument.mockResolvedValue(undefined);
  mocks.uploadGeneratedPdf.mockResolvedValue({
    id: "saved-1",
    emailSent: false,
  });
  mocks.shares.mockResolvedValue({
    data: [],
    next_cursor: null,
    prev_cursor: null,
  });
  mocks.partyList.mockResolvedValue({
    data: [
      {
        id: "party-1",
        display_name: "Sample customer",
        type: "customer",
        state_code: "27",
        is_active: true,
        addresses: [],
      },
      {
        id: "party-2",
        display_name: "Sample vendor",
        type: "vendor",
        state_code: "29",
        is_active: true,
        addresses: [],
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 2,
  });
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true),
  );
});

describe("sales screens", () => {
  it("creates and selects a customer from the invoice customer drawer", async () => {
    const newCustomer = {
      id: "party-new",
      type: "customer" as const,
      display_name: "New customer",
      state_code: "27",
      is_active: true,
      addresses: [],
    };
    mocks.partyCreate.mockResolvedValue(newCustomer);
    renderBuilder("/invoices/new?type=sales_invoice", "C-1", [
      "sales.manage",
      "party.manage",
    ]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Create customer" }),
    );
    const drawer = await screen.findByRole("dialog", {
      name: "Create Customer",
    });
    expect(drawer).toBeVisible();
    expect(
      Array.from(
        drawer.querySelectorAll(".party-form-section h2"),
        (heading) => heading.textContent,
      ),
    ).toEqual(["Tax Registration", "Basic Details", "Addresses"]);
    fireEvent.change(screen.getByLabelText(/Display name/), {
      target: { value: "New customer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mocks.partyCreate).toHaveBeenCalledOnce());
    expect(mocks.partyCreate).toHaveBeenCalledWith(
      "C-1",
      expect.objectContaining({
        type: "customer",
        display_name: "New customer",
      }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Create Customer" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Party")).toHaveValue("New customer");
    expect(screen.getByLabelText("Place of supply")).toHaveValue("27");
  });

  it("hides direct customer creation without party management permission", async () => {
    renderBuilder();
    await screen.findByLabelText("Party");
    expect(
      screen.queryByRole("button", { name: "Create customer" }),
    ).not.toBeInTheDocument();
  });

  it("shows payment state in its own column, separate from document status", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...issuedDocument,
          id: "unpaid",
          document_number: "INV-UNPAID",
          paid_amount: "0.00",
          settled_amount: "0.00",
          balance: "1180.00",
        },
        {
          ...issuedDocument,
          id: "partial",
          document_number: "INV-PARTIAL",
          settled_amount: "500.00",
          balance: "680.00",
        },
        {
          ...issuedDocument,
          id: "paid",
          document_number: "INV-PAID",
          paid_amount: "1180.00",
          settled_amount: "1180.00",
          balance: "0.00",
        },
        {
          ...issuedDocument,
          id: "draft-zero",
          status: "draft",
          document_number: "INV-DRAFT-ZERO",
          paid_amount: "0.00",
          balance: "0.00",
          totals: { subtotal: "0.00", grand_total: "0.00" },
        },
        {
          ...issuedDocument,
          id: "unavailable",
          document_number: "INV-UNAVAILABLE",
        },
        {
          ...issuedDocument,
          id: "order",
          document_type: "sales_order",
          document_number: "SO-001",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderSales("/invoices", null, "C-1", ["sales.manage"], null, [
      "sales.view",
      "sales.manage",
      "payment.manage",
    ]);

    const table = await screen.findByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Payment Status" }),
    ).toBeVisible();
    expect(
      within(table).getByRole("columnheader", { name: "Paid Amount" }),
    ).toBeVisible();
    for (const [number, paymentStatus, statusClass] of [
      ["INV-UNPAID", "Unpaid", "unpaid"],
      ["INV-PARTIAL", "Partially paid", "partially-paid"],
      ["INV-PAID", "Paid", "paid"],
      ["INV-UNAVAILABLE", "Unavailable", "unavailable"],
      ["SO-001", "Not applicable", "not-applicable"],
    ]) {
      const row = within(table).getByRole("row", { name: new RegExp(number) });
      expect(within(row).getByText("Issued")).toBeVisible();
      const status = within(row).getByText(paymentStatus);
      expect(status).toBeVisible();
      expect(status).toHaveClass("invoice-payment-status", statusClass);
    }
    const draftRow = within(table).getByRole("row", {
      name: /INV-DRAFT-ZERO/,
    });
    expect(within(draftRow).getByText("Draft")).toBeVisible();
    expect(within(draftRow).getByText("Not applicable")).toHaveClass(
      "invoice-payment-status",
      "not-applicable",
    );
    fireEvent.mouseEnter(
      within(draftRow).getByLabelText("More actions for INV-DRAFT-ZERO"),
    );
    const disabledPaymentAction = await screen.findByRole("button", {
      name: "Record Payment (issue invoice first)",
    });
    expect(disabledPaymentAction).toBeDisabled();
    expect(disabledPaymentAction).toHaveAttribute(
      "title",
      "Issue the invoice before recording a payment.",
    );

    for (const [number, paidAmount] of [
      ["INV-UNPAID", "0.00"],
      ["INV-PARTIAL", "500.00"],
      ["INV-PAID", "1180.00"],
      ["INV-UNAVAILABLE", "—"],
    ]) {
      const row = within(table).getByRole("row", { name: new RegExp(number) });
      expect(within(row).getAllByRole("cell")[5]).toHaveTextContent(
        paidAmount === "—" ? "—" : formatIndianRupees(paidAmount),
      );
    }
  });

  it("uses backend settled and TDS amounts without deriving totals", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...issuedDocument,
          id: "invoice-with-tds",
          document_number: "INV-TDS",
          paid_amount: "0.00",
          settled_amount: "10000.00",
          balance: "90000.00",
          tds_adjusted_amount: "10000.00",
          totals: { grand_total: "100000.00" },
        },
        {
          ...issuedDocument,
          id: "invoice-without-tds",
          document_number: "INV-NO-TDS",
          paid_amount: "0.00",
          balance: "100000.00",
          tds_adjusted_amount: "0.00",
          totals: { grand_total: "100000.00" },
        },
        {
          ...issuedDocument,
          id: "invoice-with-tds-total",
          document_number: "INV-TDS-TOTAL",
          paid_amount: "0.00",
          settled_amount: "10000.00",
          balance: "90000.00",
          tds_adjusted_amount: "0.00",
          tds_total: "10000.00",
          totals: { grand_total: "100000.00" },
        },
        {
          ...issuedDocument,
          id: "invoice-with-tcs",
          document_number: "INV-TCS",
          settled_amount: "100000.00",
          balance: "0.00",
          totals: { grand_total: "100000.00", tcs_amount: "7500.00" },
        },
        {
          ...issuedDocument,
          id: "invoice-without-paid-amount",
          document_number: "INV-NO-CASH-PAID-FIELD",
          balance: "90000.00",
          tds_adjusted_amount: "10000.00",
          totals: { grand_total: "100000.00" },
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderSales("/invoices", null, "C-1", ["sales.manage"], null, [
      "sales.view",
      "sales.manage",
      "payment.manage",
    ]);

    const table = await screen.findByRole("table");
    const tdsRow = within(table).getByRole("row", { name: /INV-TDS\s/ });
    const paidAmountCell = within(tdsRow).getAllByRole("cell")[5];
    expect(paidAmountCell).toHaveTextContent(formatIndianRupees("10000.00"));
    expect(within(tdsRow).getAllByRole("cell")[6]).toHaveTextContent(
      formatIndianRupees("90000.00"),
    );
    const breakdownButton = within(tdsRow).getByRole("button", {
      name: "Payment breakdown for invoice INV-TDS",
    });
    fireEvent.mouseEnter(breakdownButton);

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Payment Breakdown");
    expect(tooltip).not.toHaveTextContent("Cash paid");
    expect(tooltip).toHaveTextContent("TDS");
    expect(tooltip).toHaveTextContent(formatIndianRupees("10000.00"));

    const invoiceWithoutTds = within(table).getByRole("row", {
      name: /INV-NO-TDS/,
    });
    expect(
      within(invoiceWithoutTds).queryByRole("button", {
        name: /Payment breakdown/,
      }),
    ).not.toBeInTheDocument();

    const invoiceWithTcs = within(table).getByRole("row", {
      name: /INV-TCS/,
    });
    expect(
      within(invoiceWithTcs).queryByRole("button", {
        name: /Payment breakdown/,
      }),
    ).not.toBeInTheDocument();

    const invoiceWithTdsTotal = within(table).getByRole("row", {
      name: /INV-TDS-TOTAL/,
    });
    const tdsTotalButton = within(invoiceWithTdsTotal).getByRole("button", {
      name: "Payment breakdown for invoice INV-TDS-TOTAL",
    });
    fireEvent.mouseLeave(breakdownButton);
    await waitFor(() =>
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
    );
    fireEvent.mouseEnter(tdsTotalButton);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      formatIndianRupees("10000.00"),
    );

    const invoiceWithoutPaidAmount = within(table).getByRole("row", {
      name: /INV-NO-CASH-PAID-FIELD/,
    });
    expect(
      within(invoiceWithoutPaidAmount).getAllByRole("cell")[5],
    ).toHaveTextContent("—");
  });

  it("starts the invoice form with customer details before invoice details", () => {
    renderBuilder();

    const sectionNav = screen.getByRole("navigation", {
      name: "Form sections",
    });
    const [customerNav, detailsNav, productsNav] =
      within(sectionNav).getAllByRole("button");
    expect(customerNav).toHaveTextContent("1Customer Information");
    expect(detailsNav).toHaveTextContent("2Details");
    expect(productsNav).toHaveTextContent("3Products & Services");

    const sections = Array.from(
      document.querySelectorAll(".invoice-builder-main > section"),
      (section) => section.id,
    );
    expect(sections.slice(0, 2)).toEqual([
      "ib-section-customer",
      "ib-section-details",
    ]);
    expect(
      screen.getByRole("heading", { name: "Products & Services" }),
    ).toBeInTheDocument();
  });

  it.each([
    { action: "draft", editable: true, invoice: draftDocument },
    { action: "issued", editable: false, invoice: issuedDocument },
  ])(
    "shows the correct edit action for an $action invoice in the list",
    async ({ editable, invoice }) => {
      mocks.list.mockResolvedValueOnce({
        data: [invoice],
        next_cursor: null,
        prev_cursor: null,
      });
      mocks.get.mockResolvedValue(invoice);
      renderSales("/invoices", null);

      const invoiceRow = await screen.findByRole("row", {
        name: new RegExp(invoice.document_number ?? "Draft"),
      });
      expect(
        invoiceRow.querySelector(".invoice-avatar"),
      ).not.toBeInTheDocument();
      fireEvent.mouseEnter(
        within(invoiceRow).getByLabelText(
          `More actions for ${invoice.document_number ?? invoice.number ?? "draft"}`,
        ),
      );
      const menu = await screen.findByRole("group", {
        name: "Invoice actions",
      });
      const editLink = within(menu).queryByRole("link", {
        name: "Edit Invoice",
      });
      if (editable) {
        expect(editLink).toBeVisible();
        fireEvent.click(
          within(menu).getByRole("link", { name: "Edit Invoice" }),
        );
        expect(await screen.findByLabelText("Current route")).toHaveTextContent(
          "/invoices/doc-1/edit",
        );
      } else {
        expect(editLink).not.toBeInTheDocument();
      }
    },
  );

  it("offers payment and share actions in the invoice row menu", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...issuedDocument,
          paid_amount: "0.00",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.whatsapp.mockResolvedValueOnce({
      url: "https://wa.me/919876543210",
    });
    const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
    renderSales("/invoices", null, "C-1", ["sales.manage"], null, [
      "sales.view",
      "payment.manage",
      "output.view",
      "output.manage",
    ]);

    const invoiceRow = await screen.findByRole("row", {
      name: /SI-2026-27-000001/,
    });
    const actionTrigger = within(invoiceRow).getByLabelText(
      "More actions for SI-2026-27-000001",
    );
    fireEvent.mouseEnter(actionTrigger);
    const menu = await screen.findByRole("group", {
      name: "Invoice actions",
    });
    expect(menu.parentElement).toBe(document.body);
    expect(
      within(menu).getByRole("button", { name: "Record Payment" }),
    ).toBeVisible();
    fireEvent.click(
      within(menu).getByRole("button", { name: "Record Payment" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Record Payment" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Receipt form")).toHaveTextContent(
      "party-1doc-11180.00",
    );
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel receipt" }));

    fireEvent.mouseEnter(actionTrigger);
    const emailMenu = await screen.findByRole("group", {
      name: "Invoice actions",
    });
    fireEvent.click(
      within(emailMenu).getByRole("button", { name: "Email Invoice" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Email document" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    fireEvent.mouseEnter(actionTrigger);
    const shareMenu = await screen.findByRole("group", {
      name: "Invoice actions",
    });
    fireEvent.click(
      within(shareMenu).getByRole("button", { name: "Share via WhatsApp" }),
    );
    await waitFor(() => {
      expect(mocks.whatsapp).toHaveBeenCalledWith("C-1", "doc-1");
      expect(openWindow).toHaveBeenCalledWith(
        "https://wa.me/919876543210",
        "_blank",
        "noopener,noreferrer",
      );
    });
  });

  it("cancels issued invoices from the row actions and shows confirmation", async () => {
    const cancelledInvoice = {
      ...issuedDocument,
      status: "cancelled" as const,
    };
    mocks.list.mockResolvedValueOnce({
      data: [unpaidIssuedInvoice],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.cancel.mockResolvedValueOnce(cancelledInvoice);
    renderSales("/invoices", null);

    const invoiceRow = await screen.findByRole("row", {
      name: /SI-2026-27-000001/,
    });
    fireEvent.mouseEnter(
      within(invoiceRow).getByLabelText("More actions for SI-2026-27-000001"),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel Invoice" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Cancel this invoice?" });
    expect(dialog).toHaveTextContent("number cannot be reused");
    expect(within(dialog).getByText(/invoice SI-2026-27-000001/)).toHaveClass(
      "sx-cancellation-target",
    );
    expect(
      within(dialog).getByRole("button", { name: "Confirm cancellation" }),
    ).toHaveClass("sx-btn-danger");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm cancellation" }),
    );

    expect(
      await screen.findByText(
        "Invoice SI-2026-27-000001 cancelled successfully.",
      ),
    ).toHaveAttribute("role", "status");
    expect(mocks.cancel).toHaveBeenCalledWith("C-1", issuedDocument.id);
    expect(
      screen.queryByRole("row", { name: /SI-2026-27-000001/ }),
    ).not.toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(1);
  });

  it("refreshes the overdue invoice list after a successful cancellation", async () => {
    const cancelledInvoice = {
      ...unpaidIssuedInvoice,
      due_date: "2000-01-01",
      status: "cancelled" as const,
    };
    mocks.list
      .mockResolvedValueOnce({
        data: [{ ...unpaidIssuedInvoice, due_date: "2000-01-01" }],
        next_cursor: null,
        prev_cursor: null,
      })
      .mockResolvedValueOnce({
        data: [],
        next_cursor: null,
        prev_cursor: null,
      });
    mocks.cancel.mockResolvedValueOnce(cancelledInvoice);
    renderSales("/invoices?status=overdue", null);

    const invoiceRow = await screen.findByRole("row", {
      name: /SI-2026-27-000001/,
    });
    fireEvent.mouseEnter(
      within(invoiceRow).getByLabelText("More actions for SI-2026-27-000001"),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel Invoice" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm cancellation" }),
    );

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({ status: "overdue" }),
      expect.any(AbortSignal),
    );
    expect(
      screen.queryByRole("row", { name: /SI-2026-27-000001/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["partially paid", "500.00", "680.00"],
    ["fully paid", "0.00", "1180.00"],
  ])(
    "hides row cancellation for %s invoices",
    async (_status, balance, paid) => {
      mocks.list.mockResolvedValueOnce({
        data: [
          {
            ...issuedDocument,
            balance,
            paid_amount: paid,
          },
        ],
        next_cursor: null,
        prev_cursor: null,
      });
      renderSales("/invoices", null);

      const invoiceRow = await screen.findByRole("row", {
        name: /SI-2026-27-000001/,
      });
      fireEvent.mouseEnter(
        within(invoiceRow).getByLabelText("More actions for SI-2026-27-000001"),
      );
      const menu = await screen.findByRole("group", {
        name: "Invoice actions",
      });
      expect(
        within(menu).queryByRole("button", { name: "Cancel Invoice" }),
      ).not.toBeInTheDocument();
    },
  );

  it("opens the receipt drawer from invoice details without navigating", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      paid_amount: "0.00",
      balance: "1180.00",
    });
    renderSales(
      "/invoices/doc-1",
      null,
      "C-1",
      ["sales.manage"],
      null,
      ["sales.view"],
      ["sales.view", "payment.manage"],
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Record Payment" }),
    );

    expect(
      await screen.findByRole("dialog", { name: "Record Payment" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Receipt form")).toHaveTextContent(
      "party-1doc-11180.00",
    );
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices/doc-1",
    );
  });

  it("shows invoice notes and terms and conditions in the details", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      notes: "Delivery notes",
      terms: "Payment is due within 30 days.",
    });
    renderSales("/invoices/doc-1", null);

    expect(await screen.findByText("Notes")).toBeVisible();
    expect(screen.getByText("Delivery notes")).toBeVisible();
    expect(screen.getByText("Terms and Conditions")).toBeVisible();
    expect(screen.getByText("Payment is due within 30 days.")).toBeVisible();
  });

  it("summarizes issued invoice value, payments, outstanding, and overdue", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...issuedDocument,
          id: "summary-paid",
          paid_amount: "1180.00",
          balance: "0.00",
          due_date: "2999-01-01",
        },
        {
          ...issuedDocument,
          id: "summary-partial",
          balance: "680.00",
          due_date: "2999-01-01",
        },
        {
          ...issuedDocument,
          id: "summary-overdue",
          balance: "200.00",
          due_date: "2000-01-01",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderBuilder("/invoices");

    const invoices = within(screen.getByRole("region", { name: "Invoices" }));
    expect(await invoices.findByText("3 invoices on this page")).toBeVisible();
    const overview = await invoices.findByRole("region", {
      name: "Invoice summary",
    });
    expect(
      within(overview).getByText(formatIndianRupees("3540.00")),
    ).toBeVisible();
    expect(
      within(overview).getByText(formatIndianRupees("2660.00")),
    ).toBeVisible();
    expect(
      within(overview).getByText(formatIndianRupees("880.00")),
    ).toBeVisible();
    expect(
      within(overview).getByText(formatIndianRupees("200.00")),
    ).toBeVisible();
  });

  it("places the monthly comparison caption below its percentage", async () => {
    const asOfDate = new Date().toISOString().slice(0, 10);
    const [year, month] = asOfDate.slice(0, 7).split("-").map(Number);
    const previousMonth =
      month === 1
        ? `${year - 1}-12`
        : `${year}-${String(month - 1).padStart(2, "0")}`;
    mocks.list.mockResolvedValueOnce({
      data: [
        {
          ...issuedDocument,
          id: "current-month",
          document_date: `${asOfDate.slice(0, 7)}-01`,
        },
        {
          ...issuedDocument,
          id: "previous-month",
          document_date: `${previousMonth}-01`,
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    renderBuilder("/invoices");

    const overview = await screen.findByRole("region", {
      name: "Invoice Summary",
    });
    const captions = await within(overview).findAllByText("from last month");
    expect(captions.length).toBeGreaterThan(0);
    captions.forEach((caption) => {
      expect(caption).toHaveClass("invoice-stat-trend-caption");
      expect(caption.previousElementSibling).toHaveClass(
        "invoice-stat-trend-value",
      );
    });
  });

  it("renders list totals, filters, and cursor navigation", async () => {
    renderBuilder("/invoices?status=issued");
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(await screen.findByLabelText("Document type")).toHaveValue(
      "sales_invoice",
    );
    expect(
      screen.queryByRole("button", { name: "Compact" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Comfortable" }),
    ).not.toBeInTheDocument();
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({ document_type: "sales_invoice" }),
      expect.any(AbortSignal),
    );
    expect(await screen.findByText("SI-2026-27-000001")).toBeVisible();
    expect(screen.getAllByText("₹ 1,180.00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Issued").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: "All" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText(/Page 1 · \d+ Invoices?/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ cursor: "cursor-2" }),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ cursor: undefined }),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText("Document type"), {
      target: { value: "sales_invoice" },
    });
    fireEvent.change(screen.getByLabelText("Filter by customer"), {
      target: { value: "party-1" },
    });
    fireEvent.change(screen.getByLabelText("From date"), {
      target: { value: "2026-11-01" },
    });
    fireEvent.change(screen.getByLabelText("To date"), {
      target: { value: "2026-11-30" },
    });
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({
          document_type: "sales_invoice",
          status: "issued",
          party_id: "party-1",
          from_date: "2026-11-01",
          to_date: "2026-11-30",
        }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("limits the pending approvals view to drafts awaiting approval", async () => {
    const pendingDocument: SalesDocument = {
      ...draftDocument,
      id: "pending-approval",
      approval_status: "pending",
      document_number: null,
    };
    mocks.list.mockResolvedValueOnce({
      data: [pendingDocument, draftDocument],
      next_cursor: null,
      prev_cursor: null,
    });

    renderBuilder("/invoices?status=draft&attention=pending-approval");

    expect(
      await screen.findByRole("link", {
        name: "Open pending approval details",
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Open draft details" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear Filters" })).toBeVisible();
  });

  it.each([
    [
      "paid",
      "Paid",
      ["INV-PAID"],
      ["INV-UNPAID", "INV-PARTIAL", "INV-OVERDUE"],
    ],
    [
      "pending",
      "Pending",
      ["INV-UNPAID", "INV-PARTIAL"],
      ["INV-PAID", "INV-OVERDUE"],
    ],
    [
      "overdue",
      "Overdue",
      ["INV-OVERDUE"],
      ["INV-PAID", "INV-UNPAID", "INV-PARTIAL"],
    ],
  ] as const)(
    "opens the %s invoice view from its payment status",
    async (paymentStatus, tabLabel, visibleInvoices, hiddenInvoices) => {
      mocks.list.mockResolvedValueOnce({
        data: [
          {
            ...unpaidIssuedInvoice,
            document_number: "INV-UNPAID",
          },
          {
            ...unpaidIssuedInvoice,
            id: "partial",
            document_number: "INV-PARTIAL",
            paid_amount: "500.00",
            balance: "680.00",
          },
          {
            ...unpaidIssuedInvoice,
            id: "paid",
            document_number: "INV-PAID",
            paid_amount: "1180.00",
            balance: "0.00",
          },
          {
            ...unpaidIssuedInvoice,
            id: "overdue",
            document_number: "INV-OVERDUE",
            due_date: "2000-01-01",
          },
        ],
        next_cursor: null,
        prev_cursor: null,
      });

      renderBuilder(`/invoices?status=issued&payment_status=${paymentStatus}`);

      const table = await screen.findByRole("table");
      expect(screen.getByRole("tab", { name: tabLabel })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      for (const invoiceNumber of visibleInvoices) {
        expect(
          within(table).getByRole("row", {
            name: new RegExp(invoiceNumber),
          }),
        ).toBeVisible();
      }
      for (const invoiceNumber of hiddenInvoices) {
        expect(
          within(table).queryByRole("row", {
            name: new RegExp(invoiceNumber),
          }),
        ).not.toBeInTheDocument();
      }
    },
  );

  it("uses the invoice status in the URL and keeps the selected tab in sync", async () => {
    const paidInvoice: SalesDocument = {
      ...issuedDocument,
      id: "paid-invoice",
      document_number: "SI-PAID",
      paid_amount: "1180.00",
      balance: "0.00",
    };
    mocks.list.mockImplementation(
      async (_companyId: string, params: { status?: string }) => ({
        data: params.status === "paid" ? [paidInvoice] : [],
        next_cursor: null,
        prev_cursor: null,
      }),
    );

    renderBuilder("/invoices?status=paid", "C-1", [
      "sales.view",
      "sales.manage",
    ]);

    expect(await screen.findByText("SI-PAID")).toBeVisible();
    expect(screen.getByRole("tab", { name: "Paid" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices?status=paid",
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenCalledWith(
        "C-1",
        expect.objectContaining({ status: "paid" }),
        expect.any(AbortSignal),
      ),
    );

    fireEvent.click(screen.getByRole("tab", { name: "Pending" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices?status=pending",
    );
    expect(
      await screen.findByRole("heading", { name: "No data found" }),
    ).toBeVisible();
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({ status: "pending" }),
      expect.any(AbortSignal),
    );

    const emptyState = screen
      .getByRole("heading", { name: "No data found" })
      .closest(".invoice-state-panel");
    if (!(emptyState instanceof HTMLElement))
      throw new Error("Invoice empty state was not rendered.");
    fireEvent.click(
      within(emptyState).getByRole("button", { name: "Clear Filters" }),
    );
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices",
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ status: "all" }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("limits the missing due date view to issued invoices without a due date", async () => {
    const noDueDateDocument: SalesDocument = {
      ...issuedDocument,
      id: "no-due-date",
      document_number: "SI-NO-DUE-DATE",
      due_date: undefined,
    };
    mocks.list.mockResolvedValueOnce({
      data: [issuedDocument, noDueDateDocument],
      next_cursor: null,
      prev_cursor: null,
    });

    renderBuilder("/invoices?status=issued&attention=no-due-date");

    expect(await screen.findByText("SI-NO-DUE-DATE")).toBeVisible();
    expect(screen.queryByText("SI-2026-27-000001")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear Filters" })).toBeVisible();
  });

  it("limits the overdue view to issued invoices past due with a balance", async () => {
    const overdueDocument: SalesDocument = {
      ...issuedDocument,
      id: "overdue-invoice",
      document_number: "SI-OVERDUE",
      due_date: "2000-01-01",
      balance: "100.00",
    };
    const currentDocument: SalesDocument = {
      ...issuedDocument,
      id: "current-invoice",
      document_number: "SI-CURRENT",
      due_date: "2099-01-01",
      balance: "100.00",
    };
    mocks.list.mockResolvedValueOnce({
      data: [overdueDocument, currentDocument],
      next_cursor: null,
      prev_cursor: null,
    });

    renderBuilder("/invoices?status=issued&attention=overdue");

    expect(await screen.findByText("SI-OVERDUE")).toBeVisible();
    expect(screen.queryByText("SI-CURRENT")).not.toBeInTheDocument();
  });

  it("defaults the invoice list to invoices", async () => {
    renderSales("/invoices", null);

    await waitFor(() =>
      expect(mocks.list).toHaveBeenCalledWith(
        "C-1",
        expect.objectContaining({ document_type: "sales_invoice" }),
        expect.any(AbortSignal),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(await screen.findByLabelText("Document type")).toHaveValue(
      "sales_invoice",
    );
  });

  it("keeps historical returns and credit notes visible without filters", async () => {
    const quotation: SalesDocument = {
      ...draftDocument,
      id: "quote-1",
      document_type: "sales_quote",
    };
    const salesOrder: SalesDocument = {
      ...draftDocument,
      id: "order-1",
      document_type: "sales_order",
    };
    const legacyReturn: SalesDocument = {
      ...draftDocument,
      id: "return-1",
      document_type: "sales_return",
    };
    const legacyCreditNote: SalesDocument = {
      ...draftDocument,
      id: "credit-note-1",
      document_type: "sales_credit_note",
    };
    const legacyChallan: SalesDocument = {
      ...draftDocument,
      id: "challan-1",
      document_type: "delivery_challan",
      document_number: "DC/26-27/000001",
    };
    mocks.list.mockResolvedValueOnce({
      data: [
        quotation,
        salesOrder,
        legacyReturn,
        legacyCreditNote,
        legacyChallan,
      ],
      next_cursor: null,
      prev_cursor: null,
    });

    renderBuilder("/invoices?document_type=delivery_challan");
    const challanLink = await screen.findByRole("link", {
      name: "Open DC/26-27/000001 details",
    });
    const invoices = within(screen.getByRole("region", { name: "Invoices" }));
    fireEvent.click(invoices.getByRole("button", { name: "Filter1" }));
    const filters = within(invoices.getByLabelText("Invoice filters"));

    const typeSelect = await filters.findByLabelText("Document type");
    expect(typeSelect).toHaveValue("all");
    expect(
      within(typeSelect)
        .getAllByRole("option")
        .map((option) => option.getAttribute("value")),
    ).toEqual([
      "all",
      "sales_invoice",
      "sales_quote",
      "sales_proforma",
      "sales_order",
    ]);
    expect(await screen.findByText("Sales order")).toBeVisible();
    expect(challanLink).toBeVisible();
    expect(screen.getByText("Sales return")).toBeVisible();
    expect(screen.getByText("Sales credit note")).toBeVisible();
    expect(mocks.list).toHaveBeenCalledWith(
      "C-1",
      expect.objectContaining({ document_type: "all" }),
      expect.any(AbortSignal),
    );

    fireEvent.change(typeSelect, { target: { value: "sales_order" } });
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        "C-1",
        expect.objectContaining({ document_type: "sales_order" }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("issues draft invoices from the list and reports pending approval", async () => {
    const pendingDocument = {
      ...draftDocument,
      approval_status: "pending",
    };
    mocks.list.mockResolvedValueOnce({
      data: [draftDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.list.mockResolvedValue({
      data: [pendingDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.issue.mockResolvedValue({
      responseStatus: 202,
      document: pendingDocument,
      approval: { id: "12", status: "pending" },
    });

    renderBuilder("/invoices");
    await screen.findByRole("link", { name: "Open draft details" });
    fireEvent.mouseEnter(screen.getByLabelText(/^More actions for/));
    fireEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    confirmInvoiceIssue();

    await waitFor(() =>
      expect(mocks.issue).toHaveBeenCalledWith("C-1", draftDocument.id),
    );
    expect(
      await screen.findByText(
        "Issue request #12 submitted; this invoice is pending approval.",
      ),
    ).toBeVisible();
    expect(await screen.findAllByText("Pending Approval")).not.toHaveLength(0);
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });

  it("reconciles an issued invoice when the issue response is lost", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [draftDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.list.mockResolvedValue({
      data: [issuedDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.issue.mockRejectedValueOnce(
      new ApiError({
        status: 0,
        kind: "timeout",
        message: "The request timed out.",
      }),
    );
    mocks.get.mockResolvedValueOnce(issuedDocument);

    renderSales("/invoices", null);
    await screen.findByRole("link", { name: "Open draft details" });
    fireEvent.mouseEnter(screen.getByLabelText(/^More actions for/));
    fireEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    confirmInvoiceIssue();

    expect(
      await screen.findByText(
        "Invoice successfully generated! Your billing process is complete.",
      ),
    ).toBeVisible();
    expect(mocks.get).toHaveBeenCalledWith("C-1", draftDocument.id, undefined);
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Issue this invoice?" }),
      ).not.toBeInTheDocument(),
    );
    expect(await screen.findByText("Issued")).toBeVisible();
  });

  it("closes the issue dialog when the server issues before the response settles", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [draftDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.list.mockResolvedValue({
      data: [issuedDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.issue.mockImplementation(() => new Promise(() => {}));
    mocks.get.mockResolvedValueOnce(issuedDocument);

    renderSales("/invoices", null);
    await screen.findByRole("link", { name: "Open draft details" });
    fireEvent.mouseEnter(screen.getByLabelText(/^More actions for/));
    fireEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    confirmInvoiceIssue();

    expect(
      await screen.findByText(
        "Thanks for issuing this invoice.",
        {},
        { timeout: 5000 },
      ),
    ).toBeVisible();
    expect(mocks.get).toHaveBeenCalledWith(
      "C-1",
      draftDocument.id,
      expect.any(AbortSignal),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Issue this invoice?" }),
      ).not.toBeInTheDocument(),
    );
  });

  it.each(["admin", "owner"])(
    "does not show an approval-pending state when %s issue is misrouted",
    async (role) => {
      const pendingDocument = {
        ...draftDocument,
        approval_status: "pending",
      };
      mocks.get.mockResolvedValue(draftDocument);
      mocks.issue.mockResolvedValue({
        responseStatus: 202,
        document: pendingDocument,
        approval: { id: "12", status: "pending" },
      });
      renderSales("/invoices/doc-1", null, "C-1", ["sales.manage"], role);

      fireEvent.click(
        await screen.findByRole("button", { name: "Issue Invoice" }),
      );
      confirmInvoiceIssue();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The server routed an owner/admin issue request for approval. The invoice remains a draft; the backend must issue owner/admin requests directly.",
      );
      expect(screen.getByRole("heading", { name: "Draft" })).toBeVisible();
      expect(screen.queryByText("Pending Approval")).not.toBeInTheDocument();
      expect(
        await screen.findByRole("button", { name: "Issue Unavailable" }),
      ).toBeDisabled();
    },
  );

  it("does not label a misrouted admin list issue as pending approval", async () => {
    const pendingDocument = {
      ...draftDocument,
      approval_status: "pending",
    };
    mocks.list.mockResolvedValueOnce({
      data: [draftDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.list.mockResolvedValue({
      data: [pendingDocument],
      next_cursor: null,
      prev_cursor: null,
    });
    mocks.issue.mockResolvedValue({
      responseStatus: 202,
      document: pendingDocument,
      approval: { id: "12", status: "pending" },
    });
    renderSales("/invoices", null, "C-1", ["sales.manage"], "admin");

    await screen.findByRole("link", { name: "Open draft details" });
    fireEvent.mouseEnter(screen.getByLabelText(/^More actions for/));
    fireEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    confirmInvoiceIssue();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server routed an owner/admin issue request for approval.",
    );
    expect(screen.queryByText("Pending Approval")).not.toBeInTheDocument();
    await screen.findByRole("link", { name: "Open draft details" });
    fireEvent.mouseEnter(screen.getByLabelText(/^More actions for/));
    expect(
      await screen.findByRole("button", { name: "Issue Unavailable" }),
    ).toBeDisabled();
  });

  it("aborts pending list work when the company changes", async () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/invoices"]}>
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    const firstSignal = mocks.list.mock.calls[0][2] as AbortSignal;
    rerender(
      <MemoryRouter initialEntries={["/invoices"]}>
        <SalesListPage permissions={["sales.view"]} companyId="C-2" />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(mocks.list).toHaveBeenCalledWith(
        "C-2",
        expect.any(Object),
        expect.any(AbortSignal),
      ),
    );
    expect(firstSignal.aborted).toBe(true);
  });

  it("keeps historical sales returns read-only without catalog lookups", async () => {
    mocks.get.mockResolvedValue({
      ...draftDocument,
      document_type: "sales_return",
      lines: [
        {
          id: "line-1",
          product_id: "product-id-1",
          variant_id: "product-1",
          item_name: "Notebook product",
          quantity: "1.000",
          unit_price: "10.00",
        },
      ],
    });
    const renderForCompany = (companyId: string) => (
      <MemoryRouter initialEntries={["/invoices/doc-1/edit"]}>
        <Routes>
          <Route
            path="/invoices/:id/edit"
            element={
              <SalesBuilderPage
                permissions={["sales.manage"]}
                companyId={companyId}
              />
            }
          />
        </Routes>
      </MemoryRouter>
    );
    render(renderForCompany("C-1"));
    expect(
      await screen.findByText(
        "Sales returns are read-only. Historical return records remain available.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "View document" })).toBeVisible();
    expect(mocks.listProducts).not.toHaveBeenCalled();
    expect(mocks.listVariants).not.toHaveBeenCalled();
  });

  it("shows a financial year name instead of its id", async () => {
    mocks.get.mockResolvedValue(issuedDocument);
    renderDetail(["sales.view"]);

    expect(await screen.findByText("2026-27")).toBeVisible();
    expect(screen.queryByText("fy-1")).not.toBeInTheDocument();
  });

  it("renders server detail totals and offers invoice edit controls", async () => {
    mocks.get
      .mockResolvedValueOnce(issuedDocument)
      .mockResolvedValueOnce(draftDocument);
    const firstRender = render(
      <MemoryRouter initialEntries={["/invoices/doc-1"]}>
        <Routes>
          <Route
            path="/invoices/:id"
            element={
              <SalesDetailPage
                permissions={["sales.view", "sales.manage", "output.view"]}
                companyId="C-1"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "Invoice summary" }),
    ).toBeVisible();
    expect(screen.getByText("₹ 1,180.00")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Edit Invoice" }),
    ).not.toBeInTheDocument();
    firstRender.unmount();
    mocks.get.mockResolvedValue(draftDocument);
    render(
      <MemoryRouter initialEntries={["/invoices/doc-1"]}>
        <Routes>
          <Route
            path="/invoices/:id"
            element={
              <SalesDetailPage
                permissions={["sales.view", "sales.manage"]}
                companyId="C-1"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("button", { name: "Edit Invoice" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Issue Invoice" })).toBeVisible();
  });

  it("issues a draft from its detail page and shows approval-pending responses", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    mocks.issue.mockResolvedValue({
      responseStatus: 202,
      document: { ...draftDocument, approval_status: "pending" },
      approval: { id: "12", status: "pending" },
    });
    renderSales("/invoices/doc-1", null);

    fireEvent.click(
      await screen.findByRole("button", { name: "Issue Invoice" }),
    );
    confirmInvoiceIssue();

    await waitFor(() =>
      expect(mocks.issue).toHaveBeenCalledWith("C-1", draftDocument.id),
    );
    expect(
      await screen.findByText(
        "Issue request #12 submitted; this invoice is pending approval.",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Pending Approval" }),
    ).toBeVisible();
    expect(screen.getAllByText("Pending Approval")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Issue Invoice" }),
    ).toBeDisabled();
  });

  it("shows a direct issue response as issued without an approval notice", async () => {
    const newlyIssued = {
      ...issuedDocument,
      document_number: "INV-1TC/2026-27/065",
      warehouse_id: "wh-1",
    };
    mocks.get.mockResolvedValue({
      ...draftDocument,
      warehouse_id: "wh-1",
    });
    mocks.issue.mockResolvedValue({
      responseStatus: 200,
      document: newlyIssued,
    });
    renderSales("/invoices/doc-1", null);

    fireEvent.click(
      await screen.findByRole("button", { name: "Issue Invoice" }),
    );
    confirmInvoiceIssue();

    expect(
      await screen.findByText(
        "Invoice successfully generated! Your billing process is complete.",
      ),
    ).toBeVisible();
    expect(mocks.issue).toHaveBeenCalledWith("C-1", draftDocument.id, "wh-1");
    expect(
      screen.getByRole("heading", { name: "INV-1TC/2026-27/065" }),
    ).toBeVisible();
    expect(screen.getByText("Issued")).toBeVisible();
    expect(screen.queryByText("Pending Approval")).not.toBeInTheDocument();
  });

  it("renders detail errors and request IDs from server failures", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        message: "Forbidden",
        requestId: "req-denied",
      }),
    );
    render(
      <MemoryRouter initialEntries={["/invoices/doc-1"]}>
        <Routes>
          <Route
            path="/invoices/:id"
            element={
              <SalesDetailPage permissions={["sales.view"]} companyId="C-1" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Forbidden Request ID: req-denied"),
    ).toBeVisible();
  });

  it("renders empty and failed list states and retries", async () => {
    mocks.list
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        data: [],
        next_cursor: null,
        prev_cursor: null,
      });
    render(
      <MemoryRouter initialEntries={["/invoices"]}>
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No data found")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Create Invoice" }),
    ).not.toBeInTheDocument();
  });

  it("explains when there is no open financial year", async () => {
    mocks.listOpenFinancialYears.mockResolvedValue([]);
    renderBuilder(undefined, "C-1", ["sales.manage", "financial_year.manage"]);
    expect(
      await screen.findByText(/No OPEN financial year is available/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Manage financial years" }),
    ).toHaveAttribute("href", "/admin/financial-years");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeVisible();
  });

  it("searches parties, shows outstanding invoices, and keeps them out of the invoice total", async () => {
    mocks.partyList.mockResolvedValue({
      data: [
        {
          id: "party-1",
          display_name: "Sample customer",
          type: "customer",
          state_code: "27",
          is_active: true,
          addresses: [],
        },
        {
          id: "party-3",
          display_name: "Second customer",
          type: "customer",
          state_code: "29",
          is_active: true,
          addresses: [],
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 2,
    });
    mocks.outstanding.mockImplementation(
      async (_companyId: string, params: { cursor?: string }) =>
        params.cursor
          ? {
              data: [
                {
                  document_id: "pending-3",
                  document_number: "INV-003",
                  party_id: "party-3",
                  balance: "75.00",
                },
              ],
              next_cursor: null,
              prev_cursor: "cursor-1",
            }
          : {
              data: [
                {
                  document_id: "pending-1",
                  document_number: "INV-001",
                  party_id: "party-1",
                  balance: "250.00",
                  due_date: "2026-11-30",
                },
                {
                  invoice_id: "pending-2",
                  number: "INV-002",
                  party_id: "party-1",
                  total: "150.00",
                  paid_amount: "0.00",
                },
              ],
              next_cursor: "cursor-1",
              prev_cursor: null,
            },
    );
    renderBuilder(undefined, "C-1", ["sales.manage", "payment.view"]);

    const partySearch = await screen.findByRole("combobox", { name: "Party" });
    fireEvent.focus(partySearch);
    const firstCustomer = await screen.findByRole("option", {
      name: /Sample customer/,
    });
    expect(firstCustomer).toHaveTextContent(formatIndianRupees("400.00"));
    expect(
      await screen.findByRole("option", { name: /Second customer/ }),
    ).toHaveTextContent(formatIndianRupees("75.00"));

    fireEvent.change(partySearch, { target: { value: "Sample" } });
    fireEvent.click(
      await screen.findByRole("option", { name: /Sample customer/ }),
    );
    expect(partySearch).toHaveValue("Sample customer");
    expect(await screen.findByText("Review 2 pending invoices")).toBeVisible();
    fireEvent.click(screen.getByText("Review 2 pending invoices"));
    expect(screen.getByRole("link", { name: "INV-001" })).toHaveAttribute(
      "href",
      "/invoices/pending-1",
    );
    expect(screen.getByRole("link", { name: "INV-002" })).toHaveAttribute(
      "href",
      "/invoices/pending-2",
    );
    expect(screen.getByText(/not added to this invoice/i)).toBeVisible();

    await fillInvoiceLineDetails();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(mocks.create.mock.calls[0][1].lines).toHaveLength(1);
    expect(mocks.create.mock.calls[0][1]).not.toHaveProperty(
      "linked_invoice_ids",
    );
  });

  it("does not request party balances without payment viewing permission", async () => {
    renderBuilder();
    const partySearch = await screen.findByRole("combobox", { name: "Party" });
    fireEvent.focus(partySearch);
    expect(
      await screen.findByText(
        "Payment viewing permission is required to see balances.",
      ),
    ).toBeVisible();
    expect(mocks.outstanding).not.toHaveBeenCalled();
  });

  it("surfaces party balance lookup failures instead of showing zero", async () => {
    mocks.outstanding.mockRejectedValueOnce(
      new Error("Balance service unavailable"),
    );
    renderBuilder(undefined, "C-1", ["sales.manage", "payment.view"]);
    const partySearch = await screen.findByRole("combobox", { name: "Party" });
    fireEvent.focus(partySearch);
    expect(
      await screen.findByText(
        "Could not load outstanding balances: Balance service unavailable",
      ),
    ).toBeVisible();
    expect(screen.getByText("Unavailable")).toBeVisible();
  });

  it("does not request warehouses while creating an invoice", async () => {
    mocks.listWarehouses.mockRejectedValue(
      new Error("Warehouse lookup failed"),
    );
    renderBuilder();
    expect(
      await screen.findByRole("option", { name: "2026-27" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Financial year")).toHaveValue("fy-1");
    expect(mocks.listWarehouses).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Warehouse lookup failed"),
    ).not.toBeInTheDocument();
  });

  it("prefers the current open financial year", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      { id: "fy-1", name: "2025-26", status: "open" },
      {
        id: "fy-2",
        name: "2026-27",
        status: "open",
        is_current: true,
      },
    ]);
    renderBuilder();
    await screen.findByRole("option", { name: "2026-27" });
    expect(screen.getByLabelText("Financial year")).toHaveValue("fy-2");
  });

  it("keeps Cancelled Invoices off the main invoice list", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          ...issuedDocument,
          id: "doc-1",
          status: "draft",
          document_number: null,
        },
        {
          ...issuedDocument,
          id: "doc-2",
          status: "cancelled",
          document_number: "CN-1",
        },
      ],
      next_cursor: null,
      prev_cursor: null,
    });
    render(
      <MemoryRouter initialEntries={["/invoices"]}>
        <SalesListPage
          permissions={["sales.view", "sales.manage"]}
          companyId="C-1"
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Draft")).toBeVisible();
    expect(screen.queryByText("Cancelled")).not.toBeInTheDocument();
    expect(screen.queryByText("CN-1", { exact: true })).not.toBeInTheDocument();
  });

  it("lists only Cancelled Invoices on the Cancelled Invoices page", async () => {
    const cancelledInvoice: SalesDocument = {
      ...issuedDocument,
      id: "cancelled-invoice",
      status: "cancelled",
      document_number: "SI-CANCELLED",
    };
    const cancelledQuote: SalesDocument = {
      ...cancelledInvoice,
      id: "cancelled-quote",
      document_type: "sales_quote",
      document_number: "SQ-CANCELLED",
    };
    mocks.list.mockResolvedValueOnce({
      data: [cancelledInvoice, cancelledQuote, issuedDocument],
      next_cursor: null,
      prev_cursor: null,
    });

    renderSales("/invoices?view=cancelled", null);

    expect(await screen.findByText("SI-CANCELLED")).toBeVisible();
    const cancelledRow = screen.getByRole("row", { name: /SI-CANCELLED/ });
    expect(
      cancelledRow.querySelector(".invoice-avatar"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("SQ-CANCELLED")).not.toBeInTheDocument();
    expect(
      screen.queryByText("SI-2026-27-000001", { exact: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: "Cancelled" }),
    ).not.toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith(
      "C-1",
      expect.objectContaining({
        document_type: "sales_invoice",
        status: "cancelled",
      }),
      expect.any(AbortSignal),
    );
    const viewLink = within(cancelledRow).getByRole("link", {
      name: "View details for SI-CANCELLED",
    });
    expect(viewLink).toHaveClass("invoice-cancelled-view-trigger");
    expect(viewLink.querySelector("svg path")).toBeInTheDocument();
    expect(viewLink.querySelectorAll("svg circle")).toHaveLength(2);
    expect(
      within(cancelledRow).queryByLabelText("More actions for SI-CANCELLED"),
    ).not.toBeInTheDocument();
    fireEvent.click(viewLink);
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices/cancelled-invoice",
    );
  });

  it("renders issued detail output and server-snapshot line values", async () => {
    mocks.sellerSettings
      .mockResolvedValueOnce({
        data: {
          seller_settings: {
            default_terms: "Payment is due within 15 days.",
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          legal_name: "Example Company",
          gstin: "27AAAAA0000A1Z5",
          address: "1 Business Road",
          city: "Mumbai",
          state_code: "27",
          postal_code: "400001",
        },
      });
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      reference: "Order ref",
      notes: "Delivery note",
      lines: [
        {
          id: "line-1",
          variant_id: "v-1",
          variant: { id: "v-1", name: "Consulting", tracking_mode: "none" },
          description: "Consulting hours",
          quantity: "2.000",
          unit_price: "500.00",
          discount_percent: "0.00",
          hsn_sac_code: "998313",
          taxable_value: "1000.00",
          cgst_amount: "90.00",
          sgst_amount: "90.00",
          igst_amount: "0.00",
          cess_amount: "0.00",
          line_total: "1180.00",
        },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/invoices/doc-1"]}>
        <Routes>
          <Route
            path="/invoices/:id"
            element={
              <SalesDetailPage
                permissions={["sales.view", "output.view"]}
                companyId="C-1"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Consulting")).toBeVisible();
    expect(screen.getByText("998313")).toBeVisible();
    expect(screen.getByText("CGST")).toBeVisible();
    expect(screen.getByText("Order ref")).toBeVisible();
    expect(screen.getByText("Delivery note")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(mocks.uploadGeneratedPdf).toHaveBeenCalled());
    const [invoiceHtml] = mocks.generatePdfBlob.mock.calls[0] as [string];
    expect(invoiceHtml).toContain("Example Company");
    expect(invoiceHtml).toContain("Mumbai, MAHARASHTRA, 400001");
    expect(mocks.downloadGeneratedPdf).not.toHaveBeenCalled();
    expect(mocks.printHtmlDocument).toHaveBeenCalledWith(invoiceHtml);
    expect(mocks.partyGet).toHaveBeenCalledWith(
      "C-1",
      "party-1",
      undefined,
      "customer",
    );
    expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
      "C-1",
      expect.any(Blob),
      "SI-2026-27-000001.pdf",
      "invoice",
      "doc-1",
    );
    expect(
      await screen.findByText(
        "PDF uploaded; no email was sent because no recipient is available",
      ),
    ).toBeVisible();
    expect(mocks.downloadPdf).not.toHaveBeenCalled();
  });

  it("shows a clear PDF error when required seller data is unavailable", async () => {
    mocks.sellerSettings.mockResolvedValueOnce({
      data: { seller_settings: {} },
    });
    mocks.get.mockResolvedValue(issuedDocument);
    renderDetail(["sales.view", "output.view"]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Download PDF" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not generate invoice PDF: Cannot print tax invoice. Missing required fields:",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("seller.company_name");
  });

  it("uses documented fallbacks for sparse detail fields and line values", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_number: null,
      number: null,
      party: undefined,
      due_date: undefined,
      place_of_supply: undefined,
      supply_category: undefined,
      financial_year_id: undefined,
      reference: undefined,
      notes: undefined,
      lines: [
        {
          id: "line-empty",
          variant_id: undefined,
          description: undefined,
          quantity: undefined,
          unit_price: undefined,
          discount_percent: undefined,
          hsn_sac_code: undefined,
          taxable_value: undefined,
          cgst_amount: undefined,
          sgst_amount: undefined,
          igst_amount: undefined,
          cess_amount: undefined,
          line_total: undefined,
          total: undefined,
        },
        { id: "line-description", description: "Manual item" },
        { id: "line-variant", variant_id: "variant-fallback" },
        {
          id: "line-total",
          line_total: undefined,
          total: "25.00",
          unit: "each",
        },
      ],
      totals: { subtotal: "12.30", tax_total: "1.00", missing: undefined },
    });
    renderBuilder("/invoices/doc-1");
    expect(await screen.findByRole("heading", { name: "Draft" })).toBeVisible();
    expect(screen.getByText("party-1")).toBeVisible();
    expect(screen.getByText("Manual item")).toBeVisible();
    expect(screen.getByText("variant-fallback")).toBeVisible();
    expect(
      screen.getAllByText("Line", { selector: ".sx-item-name" }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("—", { selector: "td" }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("25.00")).toBeVisible();
    expect(screen.getByText("₹ 12.30")).toBeVisible();
    expect(screen.getByText("Tax amount").parentElement).toHaveTextContent(
      "₹ 1.00",
    );
    expect(screen.queryByText("Reference:")).not.toBeInTheDocument();
    expect(screen.queryByText("Notes:")).not.toBeInTheDocument();
  });

  it("uses the invoice summary breakdown on document details", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      lines: [
        {
          id: "summary-line",
          item_name: "Consulting service",
          quantity: "2.000",
          unit_price: "100.00",
          discount_percent: "10.00",
          taxable_value: "180.00",
          tax_amount: "0.00",
          cgst_amount: "0.00",
          sgst_amount: "0.00",
          igst_amount: "0.00",
          cess_amount: "0.00",
        },
      ],
      totals: {
        subtotal: "180.00",
        discount_total: "20.00",
        cgst_amount: "0.00",
        sgst_amount: "0.00",
        igst_amount: "0.00",
        cess_amount: "0.00",
        grand_total: "180.00",
      },
    });
    renderDetail(["sales.view"]);

    expect(screen.queryByText("Saved PDFs")).not.toBeInTheDocument();
    const heading = await screen.findByText("Invoice summary");
    const summary = heading.closest(".invoice-summary-card");
    expect(summary).not.toBeNull();
    expect(
      within(summary as HTMLElement).getByText("Subtotal before discount")
        .parentElement,
    ).toHaveTextContent("₹ 200.00");
    expect(
      within(summary as HTMLElement).getByText("Discount %").parentElement,
    ).toHaveTextContent("10%");
    expect(
      within(summary as HTMLElement).getByText("Taxable value").parentElement,
    ).toHaveTextContent("₹ 180.00");
    expect(
      within(summary as HTMLElement).getByText("Tax amount").parentElement,
    ).toHaveTextContent("₹ 0.00");
    expect(
      within(summary as HTMLElement).getByText("Grand total").parentElement,
    ).toHaveTextContent("₹ 180.00");
    expect(within(summary as HTMLElement).queryByText("CGST")).toBeNull();
  });

  it("hides zero TDS when TCS is applied to an invoice", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      totals: {
        ...issuedDocument.totals,
        tds_amount: "0.00",
        tcs_amount: "20000.00",
      },
    });
    renderDetail(["sales.view"]);

    const heading = await screen.findByRole("heading", {
      name: "Invoice Summary",
    });
    const summary = heading.closest(".invoice-summary-card");
    expect(summary).not.toBeNull();
    expect(within(summary as HTMLElement).queryByText("TDS")).toBeNull();
    expect(within(summary as HTMLElement).getByText("TCS")).toBeVisible();
    expect(
      within(summary as HTMLElement).getByText("₹ 20,000.00"),
    ).toBeVisible();
  });

  it("shows non-zero invoice-level TDS and TCS below the invoice lines", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      lines: [
        {
          id: "tax-row-line",
          item_name: "Consulting service",
          quantity: "1.000",
          unit_price: "100000.00",
          taxable_value: "100000.00",
          line_total: "118000.00",
        },
      ],
      tds_total: "105.00",
      tcs_total: "20000.00",
      totals: {
        ...issuedDocument.totals,
        grand_total: "138000.00",
      },
    });
    renderDetail(["sales.view"]);

    const tdsRow = await screen.findByText("TDS (invoice-level)");
    const tcsRow = screen.getByText("TCS (invoice-level)");
    expect(tdsRow.closest("tr")).toHaveTextContent("105.00");
    expect(tcsRow.closest("tr")).toHaveTextContent("20000.00");
    expect(
      within(tdsRow.closest("tr") as HTMLElement).getByText("105.00"),
    ).toBeVisible();
    expect(
      within(tcsRow.closest("tr") as HTMLElement).getByText("20000.00"),
    ).toBeVisible();
    expect(screen.getByText("118000.00")).toBeVisible();
  });

  it("does not show zero invoice-level TDS or TCS rows", async () => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      tds_total: "0.00",
      tcs_total: "0.00",
    });
    renderDetail(["sales.view"]);

    await screen.findByRole("heading", { name: "Lines" });
    expect(screen.queryByText("TDS (invoice-level)")).toBeNull();
    expect(screen.queryByText("TCS (invoice-level)")).toBeNull();
  });

  it("renders the not-found detail fallback when no document is returned", async () => {
    mocks.get.mockResolvedValue(null);
    render(
      <MemoryRouter initialEntries={["/invoices/missing"]}>
        <Routes>
          <Route
            path="/invoices/:id"
            element={
              <SalesDetailPage permissions={["sales.view"]} companyId="C-1" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("404: The document was not found."),
    ).toBeVisible();
  });

  it("uses tax-rate IDs from the selector and shows server totals after save", async () => {
    renderBuilder();
    expect(await screen.findByText("Invoice summary")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Domestic" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Export" }));
    expect(screen.getByRole("radio", { name: "Export" })).toBeChecked();
    expect(
      screen.queryByText(/CGST|SGST|IGST|tax split/i),
    ).not.toBeInTheDocument();
    await fillInvoiceLineDetails();
    await screen.findByRole("option", { name: "GST 18% (18%)" });
    fireEvent.change(screen.getByLabelText("Tax rate"), {
      target: { value: "gst-1" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "50.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Invoice summary")).toBeVisible();
    expect(screen.getAllByText("₹ 50.00").length).toBeGreaterThan(0);
    expect(mocks.create).toHaveBeenCalledWith(
      "C-1",
      expect.objectContaining({
        party_id: "party-1",
        place_of_supply: "27",
        supply_category: "export",
        copy_label: "ORIGINAL FOR RECIPIENT",
        lines: [
          expect.objectContaining({
            item_name: "Notebook product",
            hsn_sac_code: "482010",
            tax_rate_id: "gst-1",
          }),
        ],
      }),
      expect.stringMatching(/^key/),
    );
    expect(mocks.listProducts).not.toHaveBeenCalled();
  });

  it("calculates a discount total when the server omits its aggregate", async () => {
    const discountedDraft: SalesDocument = {
      ...draftDocument,
      lines: [
        {
          id: "discounted-line",
          item_name: "Discounted service",
          quantity: "2.000",
          unit_price: "100.00",
          discount_percent: "10.00",
        },
      ],
      totals: {
        subtotal: "180.00",
        cgst_amount: "0.00",
        sgst_amount: "0.00",
        igst_amount: "0.00",
        cess_amount: "0.00",
        tds_amount: "0.00",
        tcs_amount: "0.00",
        round_off: "0.00",
        grand_total: "180.00",
      },
    };
    mocks.get.mockResolvedValue(discountedDraft);
    mocks.create.mockResolvedValueOnce(discountedDraft);
    renderBuilder();
    fireEvent.change(await screen.findByLabelText("Item name"), {
      target: { value: "Discounted service" },
    });
    await fillInvoiceDueDate();
    fireEvent.change(screen.getByLabelText("Discount %"), {
      target: { value: "10.00" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Invoice summary")).toBeVisible();
    const summary = screen.getByText("Invoice summary").closest(".sx-totals");
    expect(within(summary as HTMLElement).getByText("Discount")).toBeVisible();
    expect(within(summary as HTMLElement).getByText("₹ 20.00")).toBeVisible();
    expect(
      within(summary as HTMLElement).getByText("Discount %").parentElement,
    ).toHaveTextContent("10%");
    expect(
      within(summary as HTMLElement).getByText("Taxable value").parentElement,
    ).toHaveTextContent("₹ 180.00");
    expect(
      within(summary as HTMLElement).getByText("Tax amount").parentElement,
    ).toHaveTextContent("₹ 0.00");
    expect(
      within(summary as HTMLElement).getByText("Subtotal before discount")
        .parentElement,
    ).toHaveTextContent("₹ 200.00");
    expect(
      within(summary as HTMLElement).getByText("Grand total").parentElement,
    ).toHaveTextContent("₹ 180.00");
    expect(within(summary as HTMLElement).queryByText("CGST")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("SGST")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("IGST")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("Cess")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("TDS")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("TCS")).toBeNull();
    expect(within(summary as HTMLElement).queryByText("Round-off")).toBeNull();
  });

  it("offers a PDF preview for a saved draft before issue", async () => {
    const printPreview = vi
      .spyOn(
        await import("../features/sales/frontendPdf"),
        "printFrontendDocument",
      )
      .mockResolvedValue();
    mocks.sellerSettings.mockImplementation(async (path: string) => {
      if (path === "/api/v1/company") {
        return {
          data: {
            legal_name: "Techcentrica India Private Limited",
            trade_name: "TECHCENTRICA",
            address: "A-197, Sector-63",
            city: "Gurugram",
            state_code: "27",
            postal_code: "201301",
          },
        };
      }
      return {
        data: {
          company_name: "Techcentrica India Private Limited",
          logo_data_uri: "data:image/png;base64,dGVzdA==",
        },
      };
    });
    const quoteDraft = {
      ...draftDocument,
      document_type: "sales_quote" as const,
    };
    mocks.get.mockResolvedValue(quoteDraft);
    mocks.create.mockResolvedValueOnce(quoteDraft);
    renderBuilder("/invoices/new?type=sales_quote");
    expect(screen.queryByRole("button", { name: "Preview PDF" })).toBeNull();
    fireEvent.change(await screen.findByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.change(screen.getByLabelText("Copy"), {
      target: { value: "triplicate" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const previewButton = await screen.findByRole("button", {
      name: "Preview PDF",
    });
    expect(screen.getByRole("button", { name: "Issue" })).toBeVisible();
    fireEvent.click(previewButton);
    await waitFor(() => expect(printPreview).toHaveBeenCalledTimes(1));
    const pdfInput = printPreview.mock.calls[0][0];
    expect(pdfInput).toEqual(
      expect.objectContaining({
        document_type: "sales_quote",
        copy_type: "triplicate",
        copy_label: "TRIPLICATE FOR SUPPLIER",
        seller: expect.objectContaining({
          company_name: "Techcentrica India Private Limited",
          trade_name: "TECHCENTRICA",
          address: expect.objectContaining({
            address_line1: "A-197, Sector-63",
            state_name: "MAHARASHTRA",
          }),
        }),
        customer: expect.objectContaining({
          display_name: "Sample customer",
        }),
      }),
    );
  });

  it("previews a saved draft invoice without an issued document number", async () => {
    const replaceLocation = vi.fn();
    const previewWindow = {
      location: { replace: replaceLocation },
      opener: window,
      close: vi.fn(),
    } as unknown as Window;
    const openWindow = vi.spyOn(window, "open").mockReturnValue(previewWindow);
    const createObjectURL = vi.fn(() => "blob:invoice-preview");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    mocks.get.mockResolvedValue(draftDocument);
    mocks.downloadPdf.mockResolvedValue(
      new Blob(["pdf"], { type: "application/pdf" }),
    );
    renderBuilder("/invoices/doc-1/edit");

    mocks.downloadPdf.mockClear();
    mocks.partyGet.mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Preview PDF" }));
    await waitFor(() =>
      expect(mocks.downloadPdf).toHaveBeenCalledWith("C-1", "doc-1"),
    );
    expect(mocks.partyGet).not.toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith("about:blank", "_blank");
    expect(previewWindow.opener).toBeNull();
    expect(createObjectURL).toHaveBeenCalledWith(
      expect.objectContaining({ type: "application/pdf" }),
    );
    expect(replaceLocation).toHaveBeenCalledWith("blob:invoice-preview");
  });

  it("allows an invoice line without optional HSN/SAC and tax rate", async () => {
    renderBuilder();
    await screen.findByText("Invoice summary");
    await fillInvoiceDueDate();
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Manual service" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const line = mocks.create.mock.calls[0][1].lines[0];
    expect(line).toEqual(
      expect.objectContaining({ item_name: "Manual service" }),
    );
    expect(line).not.toHaveProperty("hsn_sac_code");
    expect(line).not.toHaveProperty("tax_rate_id");
  });

  it("shows mutually exclusive TDS/TCS selectors and the selected rate in the summary", async () => {
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tds-194c",
          name: "Section 194C",
          type: "tds",
          rate: "1",
          is_active: true,
        },
        {
          id: "tcs-206c",
          name: "Section 206C",
          type: "tcs",
          rate: "2",
          section_code: "206C(1H)",
          apply_on: "net",
          is_active: true,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 2,
    });
    renderBuilder();

    const tdsToggle = await screen.findByRole("checkbox", { name: "TDS" });
    const tcsToggle = screen.getByRole("checkbox", { name: "TCS" });
    const summaryHeading = screen.getByRole("heading", {
      name: "Invoice Summary",
    });
    const summary = summaryHeading.parentElement;
    if (!summary) throw new Error("Invoice summary was not rendered.");

    expect(within(summary).queryByText("TDS")).not.toBeInTheDocument();
    expect(within(summary).queryByText("TCS")).not.toBeInTheDocument();

    fireEvent.click(tdsToggle);
    expect(tdsToggle).toBeChecked();
    expect(tcsToggle).not.toBeChecked();
    expect(within(summary).getByText("TDS")).toBeVisible();
    expect(within(summary).getByText("Select a TDS section")).toBeVisible();
    fireEvent.change(screen.getByLabelText("TDS section"), {
      target: { value: "tds-194c" },
    });
    expect(await within(summary).findByText("₹ 20.00")).toBeVisible();

    fireEvent.click(tcsToggle);
    expect(tdsToggle).not.toBeChecked();
    expect(tcsToggle).toBeChecked();
    expect(within(summary).queryByText("TDS")).not.toBeInTheDocument();
    expect(within(summary).getByText("TCS")).toBeVisible();
    fireEvent.change(screen.getByLabelText("TCS section"), {
      target: { value: "tcs-206c" },
    });
    expect(
      screen.getByRole("option", {
        name: "Section 206C · 206C(1H) · 2% · Apply on net",
      }),
    ).toBeVisible();
    expect(await within(summary).findByText("TCS applies on")).toBeVisible();
    expect(within(summary).getByText("net")).toBeVisible();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("previews TCS on the server and sends the selected rate ID on invoice creation", async () => {
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tcs-inactive",
          name: "Inactive section",
          type: "tcs",
          rate: "1.00",
          section_code: "206C(1H)",
          apply_on: "net",
          is_active: false,
        },
      ],
      current_page: 1,
      last_page: 2,
      per_page: 100,
      total: 2,
    });
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tcs-206c",
          name: "Collections",
          type: "tcs",
          rate: "1.00",
          section_code: "206C(1H)",
          apply_on: "net",
          is_active: true,
        },
      ],
      current_page: 2,
      last_page: 2,
      per_page: 100,
      total: 2,
    });
    mocks.previewTcs.mockResolvedValueOnce({
      tcs_apply_on: "net",
      tcs_base_amount: "1000.00",
      tcs_total: "10.00",
      grand_total: "1010.00",
      balance: "1010.00",
    });
    renderBuilder();

    fireEvent.click(await screen.findByRole("checkbox", { name: "TCS" }));
    fireEvent.change(await screen.findByLabelText("TCS section"), {
      target: { value: "tcs-206c" },
    });
    fireEvent.change(screen.getByLabelText("Due Date"), {
      target: { value: "2999-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "1000.00" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });

    await waitFor(() => expect(mocks.previewTcs).toHaveBeenCalled());
    const [, previewInput] =
      mocks.previewTcs.mock.calls[mocks.previewTcs.mock.calls.length - 1];
    expect(previewInput).toEqual(
      expect.objectContaining({
        document_date: expect.any(String),
        tcs_rate_id: "tcs-206c",
        lines: [
          expect.objectContaining({
            item_name: "Consulting service",
            unit_price: "1000.00",
          }),
        ],
      }),
    );
    expect(previewInput).not.toHaveProperty("supply_category");
    expect(await screen.findByText("₹ 10.00")).toBeVisible();
    expect(screen.queryByText("TCS base amount")).not.toBeInTheDocument();
    expect(screen.queryByText("TCS applies on")).not.toBeInTheDocument();
    expect(screen.queryByText("Balance")).not.toBeInTheDocument();
    expect(screen.getByText("Grand total")).toBeVisible();
    expect(screen.getByText("₹ 1,010.00")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    const createInput = mocks.create.mock.calls[0][1];
    expect(createInput).toEqual(
      expect.objectContaining({ tcs_rate_id: "tcs-206c" }),
    );
    expect(createInput).not.toHaveProperty("tds_rate_id");
    expect(createInput).not.toHaveProperty("tcs_total");
  });

  it("sends null when removing TCS from an existing invoice draft", async () => {
    const tcsDraft: SalesDocument = {
      ...invoiceWithLines,
      status: "draft",
      tcs_rate_id: "tcs-206c",
    };
    mocks.get.mockResolvedValueOnce(tcsDraft);
    mocks.update.mockResolvedValueOnce(draftDocument);
    renderBuilder("/invoices/tcs-draft/edit");

    const tcsToggle = await screen.findByRole("checkbox", { name: "TCS" });
    expect(tcsToggle).toBeChecked();
    fireEvent.click(tcsToggle);
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    expect(mocks.update.mock.calls[0][2]).toHaveProperty("tcs_rate_id", null);
  });

  it("sends the selected TCS rate ID when updating an invoice draft", async () => {
    const tcsDraft: SalesDocument = {
      ...invoiceWithLines,
      status: "draft",
      tcs_rate_id: "tcs-old",
    };
    mocks.get.mockResolvedValueOnce(tcsDraft);
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tcs-old",
          name: "Existing section",
          type: "tcs",
          rate: "1.00",
          section_code: "206C(1H)",
          apply_on: "net",
          is_active: true,
        },
        {
          id: "tcs-new",
          name: "Updated section",
          type: "tcs",
          rate: "2.00",
          section_code: "206C(1H)",
          apply_on: "total",
          is_active: true,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 2,
    });
    mocks.update.mockResolvedValueOnce({
      ...tcsDraft,
      tcs_rate_id: "tcs-new",
    });
    renderBuilder("/invoices/tcs-draft/edit");

    await screen.findByRole("checkbox", { name: "TCS" });
    fireEvent.change(await screen.findByLabelText("TCS section"), {
      target: { value: "tcs-new" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    expect(mocks.update.mock.calls[0][2]).toHaveProperty(
      "tcs_rate_id",
      "tcs-new",
    );
  });

  it("sends the selected TDS rate ID and displays the server-calculated TDS total", async () => {
    const serverTdsInvoice: SalesDocument = {
      ...draftDocument,
      id: "tds-invoice",
      tds_rate_id: "tds-senior",
      tds_rate: "10.00",
      tds_total: "100.00",
      paid_amount: "0.00",
      tds_adjusted_amount: "0.00",
      balance: "900.00",
      payment_status: null,
      totals: { grand_total: "900.00", tds_amount: "100.00" },
    };
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tds-senior",
          name: "Senior citizens",
          type: "tds",
          rate: "10.00",
          is_active: true,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    mocks.previewTds.mockImplementation(
      async (_company: string, input: { tds_rate_id: string }) => ({
        tds_rate_id: input.tds_rate_id,
        tds_base_amount: "1000.00",
        tds_total: "100.00",
        grand_total: "900.00",
      }),
    );
    mocks.create.mockResolvedValueOnce(serverTdsInvoice);
    mocks.get.mockResolvedValueOnce(serverTdsInvoice);
    renderBuilder();

    await screen.findByRole("checkbox", { name: "TDS" });
    fireEvent.click(screen.getByRole("checkbox", { name: "TDS" }));
    fireEvent.change(await screen.findByLabelText("TDS section"), {
      target: { value: "tds-senior" },
    });
    fireEvent.change(screen.getByLabelText("Due Date"), {
      target: { value: "2999-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    await waitFor(() => expect(mocks.previewTds).toHaveBeenCalled());
    const [, previewInput] =
      mocks.previewTds.mock.calls[mocks.previewTds.mock.calls.length - 1];
    expect(previewInput).toEqual(
      expect.objectContaining({
        document_date: expect.any(String),
        tds_rate_id: "tds-senior",
        supply_category: "domestic",
        addons: [],
        lines: [
          expect.objectContaining({
            item_name: "Consulting service",
            unit_price: "0.00",
          }),
        ],
      }),
    );
    expect(await screen.findByText("₹ 100.00")).toBeVisible();
    const summaryHeading = screen.getByRole("heading", {
      name: "Invoice Summary",
    });
    const summary = summaryHeading.parentElement;
    if (!summary) throw new Error("Invoice summary was not rendered.");
    expect(
      within(summary).queryByText("10.00% Senior citizens"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("₹ 900.00")).toBeVisible();
    const previewRequestCount = mocks.previewTds.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "1000.00" },
    });
    await waitFor(() =>
      expect(mocks.previewTds.mock.calls.length).toBeGreaterThan(
        previewRequestCount,
      ),
    );
    const [, updatedPreviewInput] =
      mocks.previewTds.mock.calls[mocks.previewTds.mock.calls.length - 1];
    expect(updatedPreviewInput.lines[0].unit_price).toBe("1000.00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    const request = mocks.create.mock.calls[0][1];
    expect(request).toEqual(
      expect.objectContaining({ tds_rate_id: "tds-senior" }),
    );
    expect(request).not.toHaveProperty("tds_total");
    expect(request).not.toHaveProperty("tds_adjusted_amount");
    expect(screen.getByText("₹ 100.00")).toBeVisible();
    expect(screen.queryByText("TDS rate")).not.toBeInTheDocument();
    expect(screen.getByText("₹ 900.00")).toBeVisible();
  });

  it("keeps the selected TDS section and invoice values when the server rejects the rate", async () => {
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tds-194c",
          name: "Section 194C",
          type: "tds",
          rate: "2.00",
          is_active: true,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        message: "Invalid TDS rate",
        errors: { tds_rate_id: ["The selected TDS rate is unavailable."] },
      }),
    );
    renderBuilder();

    fireEvent.click(await screen.findByRole("checkbox", { name: "TDS" }));
    fireEvent.change(await screen.findByLabelText("TDS section"), {
      target: { value: "tds-194c" },
    });
    fireEvent.change(screen.getByLabelText("Due Date"), {
      target: { value: "2999-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("The selected TDS rate is unavailable."),
    ).toBeVisible();
    expect(screen.getByLabelText("TDS section")).toHaveValue("tds-194c");
    expect(screen.getByLabelText("Item name")).toHaveValue(
      "Consulting service",
    );
  });

  it("shows TDS preview validation errors without clearing invoice inputs", async () => {
    mocks.listTaxRates.mockResolvedValueOnce({
      data: [
        {
          id: "tds-194c",
          name: "Section 194C",
          type: "tds",
          rate: "2.00",
          is_active: true,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    mocks.previewTds.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        message: "TDS preview validation failed.",
        errors: { lines: ["Enter valid invoice line amounts."] },
      }),
    );
    renderBuilder();

    fireEvent.click(await screen.findByRole("checkbox", { name: "TDS" }));
    fireEvent.change(await screen.findByLabelText("TDS section"), {
      target: { value: "tds-194c" },
    });
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });

    expect(
      await screen.findByText(/Enter valid invoice line amounts\./),
    ).toBeVisible();
    expect(screen.getByLabelText("TDS section")).toHaveValue("tds-194c");
    expect(screen.getByLabelText("Item name")).toHaveValue(
      "Consulting service",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("requires a due date before saving a sales invoice", async () => {
    renderBuilder();
    const dueDateInput = await screen.findByLabelText("Due date");
    expect(dueDateInput).toBeRequired();
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    const form = dueDateInput.closest("form");
    if (!form) throw new Error("Invoice form was not rendered.");
    fireEvent.submit(form);

    expect(
      await screen.findByText("Add a due date to save this invoice."),
    ).toBeVisible();
    expect(screen.getByText("Enter a due date.")).toBeVisible();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("adds, removes, duplicates lines, and enforces the 100-line cap", async () => {
    renderBuilder();
    await screen.findByText("Line 1");
    expect(
      screen.queryByRole("button", { name: "Add another line" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add line" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Duplicate" })[1]);
    expect(screen.getAllByText(/Line \d+/)).toHaveLength(3);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    expect(screen.getAllByText(/Line \d+/)).toHaveLength(2);
    const addLineButton = screen.getByRole("button", { name: "Add line" });
    act(() => {
      for (let index = 0; index < 98; index += 1) {
        if (addLineButton.hasAttribute("disabled")) break;
        fireEvent.click(addLineButton);
      }
    });
    expect(screen.getAllByText(/Line \d+/)).toHaveLength(100);
    expect(screen.getByRole("button", { name: "Add line" })).toBeDisabled();
    expect(
      screen
        .getAllByRole("button", { name: "Duplicate" })
        .every((button) => button.hasAttribute("disabled")),
    ).toBe(true);
  });

  it("allows invoice creation without inventory variant or warehouse data", async () => {
    renderBuilder();
    await screen.findByText("Invoice summary");
    await fillInvoiceDueDate();
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Monthly Retainer" },
    });
    fireEvent.change(screen.getByLabelText("HSN/SAC code"), {
      target: { value: "998313" },
    });
    fireEvent.change(screen.getByLabelText("Tax rate"), {
      target: { value: "gst-1" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][1].lines[0]).toEqual(
      expect.objectContaining({
        item_name: "Monthly Retainer",
        hsn_sac_code: "998313",
      }),
    );
    expect(mocks.create.mock.calls[0][1].lines[0]).not.toHaveProperty(
      "variant_id",
    );
    expect(mocks.create.mock.calls[0][1]).not.toHaveProperty("warehouse_id");
  });

  it.each([
    "sales_return",
    "delivery_challan",
    "purchase_order",
    "purchase_invoice",
    "purchase_return",
  ])(
    "limits new sales documents to invoice, quote, and proforma when given %s",
    async (requestedType) => {
      renderBuilder(`/invoices/new?type=${requestedType}`);
      const typeSelect = await screen.findByLabelText("Document type");
      expect(typeSelect).toHaveValue("sales_invoice");
      expect(
        within(typeSelect)
          .getAllByRole("option")
          .map((option) => option.getAttribute("value")),
      ).toEqual(["sales_invoice", "sales_quote", "sales_proforma"]);
      expect(
        screen.getByText(/journal vouchers belong to accounting/i),
      ).toBeVisible();
    },
  );

  it("keeps legacy sales returns view-only", async () => {
    mocks.get.mockResolvedValue({
      ...draftDocument,
      document_type: "sales_return",
    });
    renderBuilder("/invoices/doc-1/edit");
    expect(
      await screen.findByText(
        "Sales returns are read-only. Historical return records remain available.",
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText("Document type")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View document" })).toBeVisible();
  });

  it.each(["sales_quote", "sales_proforma"])(
    "uses manual invoice fields without product or variant pickers for %s",
    async (documentType) => {
      renderBuilder(`/invoices/new?type=${documentType}`);
      await screen.findByLabelText("Item name");
      await waitFor(() => expect(mocks.listTaxRates).toHaveBeenCalled());
      expect(screen.queryByLabelText("Product")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Variant")).not.toBeInTheDocument();
      expect(screen.getByLabelText("HSN/SAC code")).toBeVisible();
      expect(screen.getByLabelText("Description")).toBeVisible();
      expect(screen.getByLabelText("Quantity")).toBeVisible();
      expect(screen.getByLabelText("Unit price")).toBeVisible();
      expect(screen.getByLabelText("Price includes tax")).toBeVisible();
      expect(screen.getByLabelText("Discount %")).toBeVisible();
      expect(screen.getByLabelText("Tax rate")).toBeVisible();
      expect(screen.queryByLabelText("Cess rate")).not.toBeInTheDocument();
      expect(mocks.listProducts).not.toHaveBeenCalled();
      expect(mocks.listVariants).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Item name"), {
        target: { value: "Consulting service" },
      });
      fireEvent.change(screen.getByLabelText("HSN/SAC code"), {
        target: { value: "998313" },
      });
      fireEvent.change(screen.getByLabelText("Description"), {
        target: { value: "Monthly support" },
      });
      fireEvent.change(screen.getByLabelText("Discount %"), {
        target: { value: "5.00" },
      });
      fireEvent.change(screen.getByLabelText("Tax rate"), {
        target: { value: "gst-1" },
      });
      fireEvent.click(screen.getByLabelText("Price includes tax"));
      fireEvent.change(screen.getByLabelText("Terms and Conditions"), {
        target: { value: "Payment due on receipt." },
      });
      fireEvent.change(screen.getByLabelText(/Party/), {
        target: { value: "party-1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));

      const input = mocks.create.mock.calls[0][1];
      expect(input.document_type).toBe(documentType);
      expect(input.lines[0]).toEqual(
        expect.objectContaining({
          item_name: "Consulting service",
          hsn_sac_code: "998313",
          description: "Monthly support",
          discount_percent: "5.00",
          tax_rate_id: "gst-1",
          tax_inclusive: true,
        }),
      );
      expect(input.lines[0]).not.toHaveProperty("cess_rate_id");
      expect(input.terms).toBe("Payment due on receipt.");
      expect(input.lines[0]).not.toHaveProperty("variant_id");
      expect(mocks.listProducts).not.toHaveBeenCalled();
      expect(mocks.listVariants).not.toHaveBeenCalled();
    },
  );

  it("returns a saved quotation to the quotations list so its draft is visible", async () => {
    const quoteDraft: SalesDocument = {
      ...draftDocument,
      document_type: "sales_quote",
    };
    mocks.get.mockResolvedValue(quoteDraft);
    mocks.list.mockResolvedValue({
      data: [quoteDraft],
      next_cursor: null,
      prev_cursor: null,
    });
    renderBuilder("/invoices/doc-1/edit");

    const backLink = await screen.findByRole("link", { name: /Invoices/ });
    expect(backLink).toHaveAttribute(
      "href",
      "/invoices?document_type=sales_quote",
    );
    fireEvent.click(backLink);

    expect(
      await screen.findByRole("link", { name: "Open draft details" }),
    ).toBeVisible();
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({ document_type: "sales_quote" }),
      expect.any(AbortSignal),
    );
  });

  it("loads and saves invoice item fields when editing a draft invoice", async () => {
    mocks.get.mockResolvedValue({
      ...draftDocument,
      lines: [
        {
          id: "line-1",
          item_name: "Monthly Retainer",
          hsn_sac_code: "998313",
          tax_rate: "18.00",
          quantity: "1.000",
          unit_price: "10.00",
        },
      ],
    });
    renderBuilder("/invoices/doc-1/edit");
    const quantity = await screen.findByLabelText("Quantity");
    expect(quantity).not.toBeDisabled();
    expect(screen.getByLabelText("Item name")).toHaveValue("Monthly Retainer");
    expect(screen.getByLabelText("HSN/SAC code")).toHaveValue("998313");
    await waitFor(() =>
      expect(screen.getByLabelText("Tax rate")).toHaveValue("gst-1"),
    );
    fireEvent.change(screen.getByLabelText("Item name"), {
      target: { value: "Monthly support" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const updateInput = mocks.update.mock.calls[0][2];
    expect(updateInput).not.toHaveProperty("document_type");
    expect(updateInput).not.toHaveProperty("financial_year_id");
    expect(updateInput.document_date).toBe(draftDocument.document_date);
    expect(updateInput.due_date).toBe(draftDocument.due_date);
    expect(mocks.update.mock.calls[0][2].lines?.[0]).toEqual(
      expect.objectContaining({
        item_name: "Monthly support",
        hsn_sac_code: "998313",
      }),
    );
  });

  it("edits quote-converted sales orders with manual lines", async () => {
    const salesOrderDraft: SalesDocument = {
      ...draftDocument,
      document_type: "sales_order",
      lines: [
        {
          id: "line-1",
          description: "Backend services",
          quantity: "1.000",
          unit_price: "100000.00",
          discount_percent: "10.00",
        },
      ],
    };
    mocks.get.mockResolvedValue(salesOrderDraft);
    mocks.update.mockResolvedValue(salesOrderDraft);
    renderBuilder("/invoices/doc-1/edit");

    expect(await screen.findByLabelText("Item name")).toHaveValue(
      "Backend services",
    );
    expect(screen.queryByLabelText("Product")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Variant")).not.toBeInTheDocument();
    expect(mocks.listProducts).not.toHaveBeenCalled();
    expect(mocks.listVariants).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));

    const updatedLine = mocks.update.mock.calls[0][2].lines?.[0];
    expect(updatedLine).toEqual(
      expect.objectContaining({
        item_name: "Backend services",
        quantity: "1.000",
        unit_price: "100000.00",
        discount_percent: "10.00",
      }),
    );
    expect(updatedLine).not.toHaveProperty("variant_id");
    expect(updatedLine).not.toHaveProperty("description");
  });

  it("prefills seller invoice defaults and saves per-invoice notes and terms", async () => {
    mocks.sellerSettings.mockResolvedValueOnce({
      data: {
        seller_settings: {
          default_notes: "Default invoice notes",
          default_terms: "Default invoice terms",
        },
      },
    });
    renderBuilder();
    expect(await screen.findByLabelText("Notes")).toHaveValue(
      "Default invoice notes",
    );
    expect(await screen.findByLabelText("Terms and Conditions")).toHaveValue(
      "Default invoice terms",
    );
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Edited invoice notes" },
    });
    fireEvent.change(screen.getByLabelText("Terms and Conditions"), {
      target: { value: "Edited invoice terms" },
    });
    await fillInvoiceLineDetails();
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        notes: "Edited invoice notes",
        terms: "Edited invoice terms",
      }),
    );
  });

  it("updates the live total estimate immediately when a saved invoice price changes", async () => {
    mocks.get.mockResolvedValue({
      ...draftDocument,
      lines: [
        {
          id: "line-1",
          item_name: "Monthly Retainer",
          quantity: "2.000",
          unit_price: "100.00",
          discount_percent: "10.00",
          tax_rate: "18.00",
          tax_rate_id: "gst-1",
        },
      ],
      totals: {
        subtotal: "200.00",
        discount_total: "20.00",
        taxable_value: "180.00",
        tax_total: "32.40",
        grand_total: "212.40",
      },
    });
    renderBuilder("/invoices/doc-1/edit");
    const summary = await screen.findByText("Invoice summary");
    const summaryCard = summary.closest<HTMLElement>(".invoice-summary-card");
    if (!summaryCard) throw new Error("Invoice summary card was not rendered.");
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "200.00" },
    });
    expect(within(summaryCard).getByText("₹ 424.80")).toBeVisible();
    expect(
      within(summaryCard).getByText(
        "Please click Save draft to save the invoice details, or click Issue Invoice to proceed with invoice generation.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Out of date. Save to recalculate.")).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("marks saved totals stale after edits and uses a new key when changed payload is retried", async () => {
    mocks.create
      .mockRejectedValueOnce(
        new ApiError({ status: 0, kind: "network", message: "offline" }),
      )
      .mockRejectedValueOnce(
        new ApiError({ status: 0, kind: "network", message: "offline" }),
      )
      .mockResolvedValueOnce(draftDocument);
    renderBuilder();
    await screen.findByText("Invoice summary");
    await fillInvoiceLineDetails();
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      await screen.findByText(
        "We couldn't connect to the service. Check your connection and try again.",
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[0][2]).toBe(mocks.create.mock.calls[1][2]);
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Changed after retry" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(3));
    expect(mocks.create.mock.calls[2][2]).not.toBe(
      mocks.create.mock.calls[1][2],
    );
    expect(mocks.keyCounter).toBe(2);
  });

  it("maps dotted 422 errors and gives a new action after 409", async () => {
    mocks.create
      .mockRejectedValueOnce(
        new ApiError({
          status: 422,
          message: "Invalid fields",
          errors: {
            financial_year_id: ["Financial year is required"],
            party_id: ["Party is required"],
            lines: ["At least one line is required"],
            "lines.0": ["Line is invalid"],
            "lines.0.item_name": ["Item name is invalid"],
            "lines.0.hsn_sac_code": ["HSN/SAC code is invalid"],
            "lines.0.description": ["Description is invalid"],
            "lines.0.quantity": ["Quantity is invalid"],
            "lines.0.unit_price": ["Price is invalid"],
            "lines.0.tax_rate_id": ["Tax rate is invalid"],
          },
        }),
      )
      .mockRejectedValueOnce(new ApiError({ status: 409, message: "Conflict" }))
      .mockResolvedValueOnce(draftDocument);
    renderBuilder();
    await screen.findByText("Invoice summary");
    await fillInvoiceLineDetails();
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Financial year is required")).toBeVisible();
    expect(screen.getByText("Party is required")).toBeVisible();
    expect(screen.getByText("At least one line is required")).toBeVisible();
    expect(screen.getByText("Item name is invalid")).toBeVisible();
    expect(screen.getByText("HSN/SAC code is invalid")).toBeVisible();
    expect(screen.getByText("Line is invalid")).toBeVisible();
    expect(screen.getByText("Description is invalid")).toBeVisible();
    expect(await screen.findByText("Quantity is invalid")).toBeVisible();
    expect(screen.getByText("Price is invalid")).toBeVisible();
    expect(screen.getByText("Tax rate is invalid")).toBeVisible();
    fireEvent.change(screen.getByDisplayValue("Notebook product"), {
      target: { value: "Updated item" },
    });
    fireEvent.change(screen.getByDisplayValue("482010"), {
      target: { value: "482011" },
    });
    expect(screen.queryByLabelText(/Warehouse/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText(/Start a new save/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(3));
    expect(mocks.create.mock.calls[2][2]).not.toBe(
      mocks.create.mock.calls[1][2],
    );
  });

  it.each([
    [403, "Permission denied"],
    [429, "Too many requests"],
  ])(
    "keeps the draft and displays write failure %s",
    async (status, message) => {
      mocks.create.mockRejectedValueOnce(
        new ApiError({
          status,
          message,
          retryAfterSeconds: status === 429 ? 7 : undefined,
        }),
      );
      renderBuilder();
      await screen.findByText("Invoice summary");
      await fillInvoiceLineDetails();
      fireEvent.change(screen.getByLabelText(/Party/), {
        target: { value: "party-1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    },
  );

  it("confirms issue in-app before issuing a draft", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/invoices/doc-1/edit");
    expect(await screen.findByRole("button", { name: "Issue" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    const dialog = screen.getByRole("dialog", {
      name: "Issue this invoice?",
    });
    expect(dialog).toHaveTextContent(
      "Issuing assigns a permanent number, posts accounting entries, and locks this invoice.",
    );
    expect(window.confirm).not.toHaveBeenCalled();
    confirmInvoiceIssue();
    await waitFor(() =>
      expect(mocks.issue).toHaveBeenCalledWith("C-1", "doc-1"),
    );
  });

  it("shows a thank-you after issuing from the invoice builder", async () => {
    mocks.get.mockResolvedValueOnce(draftDocument);
    mocks.issue.mockResolvedValue({
      responseStatus: 200,
      document: issuedDocument,
    });
    renderBuilder("/invoices/doc-1/edit");

    fireEvent.click(await screen.findByRole("button", { name: "Issue" }));
    confirmInvoiceIssue();

    expect(
      await screen.findByText("Thanks for issuing this invoice."),
    ).toBeVisible();
    expect(await screen.findByText("Issued")).toBeVisible();
  });

  it("uses the financial-year ID when a year has no display name", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      { id: "fy-fallback", status: "open" },
    ]);
    renderBuilder();
    expect(
      await screen.findByRole("option", { name: "fy-fallback" }),
    ).toBeVisible();
  });

  it("does not fabricate totals when the saved draft has no totals", async () => {
    mocks.get.mockResolvedValue({ ...draftDocument, totals: undefined });
    renderBuilder("/invoices/doc-1/edit");
    await screen.findByText("Invoice summary");
    expect(screen.queryByText("₹ 0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("Grand total")).not.toBeInTheDocument();
  });

  it("returns to the document list when cancelling the builder", async () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/invoices",
    );
  });

  it("confirms and deletes a draft when the user approves", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/invoices/doc-1/edit");
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete draft" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete this draft?" });
    expect(dialog).toHaveTextContent(
      "This draft will be permanently deleted. This action cannot be undone.",
    );
    expect(
      within(dialog).getByRole("button", { name: "Delete draft" }),
    ).toHaveClass("sx-btn-danger");
    expect(window.confirm).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Delete draft" }),
    );
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("C-1", "doc-1"),
    );
  });

  it("keeps the draft when either confirmation is dismissed", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/invoices/doc-1/edit");
    fireEvent.click(await screen.findByRole("button", { name: "Issue" }));
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Issue this invoice?" }),
      ).getByRole("button", { name: "Keep draft" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Delete this draft?" }),
      ).getByRole("button", { name: "Keep draft" }),
    );
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
  });

  it.each([
    {
      status: "issued",
      message:
        "Issued invoices cannot be edited. Use a return to correct them.",
    },
    { status: "cancelled", message: "Cancelled documents are read-only." },
  ])(
    "shows a read-only state when a $status invoice is opened through the edit URL",
    async ({ status, message }) => {
      mocks.get.mockResolvedValue({ ...issuedDocument, status });
      renderBuilder("/invoices/doc-1/edit");
      expect(await screen.findByText(message)).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Save changes" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Party")).not.toBeInTheDocument();
    },
  );

  it("fails closed for missing sales.manage permission", () => {
    render(
      <MemoryRouter initialEntries={["/invoices/new?type=sales_invoice"]}>
        <SalesBuilderPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Create Invoice" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You do not have access",
    );
  });

  it("shows the requested description when creating an invoice", async () => {
    renderBuilder();

    expect(
      await screen.findByText(
        "Generate professional invoices in just a few clicks.",
      ),
    ).toBeVisible();
  });
});

it("uses list response fallbacks, removes cleared filters, and defaults new documents", async () => {
  mocks.list.mockResolvedValueOnce({
    data: [
      {
        ...issuedDocument,
        document_number: null,
        number: null,
        party: undefined,
        due_date: undefined,
        totals: { grand_total: undefined, total: "0.00" },
      },
    ],
    next: "cursor-fallback",
    previous: "previous-fallback",
  });
  renderBuilder(
    "/invoices?document_type=sales_order&status=issued&party_id=party-1&from_date=2026-01-01&to_date=2026-12-31",
  );
  const invoiceTable = await screen.findByRole("table");
  expect(within(invoiceTable).getByText("Draft")).toBeVisible();
  const invoices = within(screen.getByRole("region", { name: "Invoices" }));
  fireEvent.click(invoices.getByRole("button", { name: "Filter4" }));
  const filters = within(invoices.getByLabelText("Invoice filters"));
  expect(screen.getByText("Customer party-1")).toBeVisible();
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.getAllByText("₹ 0.00").length).toBeGreaterThan(0);
  fireEvent.change(filters.getByLabelText("Document type"), {
    target: { value: "all" },
  });
  fireEvent.click(
    within(invoices.getByRole("tablist", { name: "Invoice views" })).getByRole(
      "tab",
      { name: "All" },
    ),
  );
  fireEvent.change(filters.getByLabelText("Filter by customer"), {
    target: { value: "" },
  });
  fireEvent.change(filters.getByLabelText("From date"), {
    target: { value: "" },
  });
  fireEvent.change(filters.getByLabelText("To date"), {
    target: { value: "" },
  });
  await waitFor(() =>
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({
        document_type: "all",
        status: "issued",
        party_id: undefined,
        from_date: undefined,
        to_date: undefined,
      }),
      expect.any(AbortSignal),
    ),
  );
  expect(filters.getByLabelText("Document type")).toHaveValue("all");
  expect(
    filters.queryByRole("button", {
      name: "Clear Filters",
    }),
  ).not.toBeInTheDocument();
  expect(invoices.getByRole("button", { name: "Clear Filters" })).toBeVisible();
  const clearFiltersButton = invoices.getByRole("button", {
    name: "Clear Filters",
  });
  expect(clearFiltersButton).toHaveClass("invoice-clear-filters");
  fireEvent.click(clearFiltersButton);
  await waitFor(() =>
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({
        document_type: "sales_invoice",
        status: "all",
        party_id: undefined,
        from_date: undefined,
        to_date: undefined,
      }),
      expect.any(AbortSignal),
    ),
  );
  expect(screen.getByLabelText("Current route")).toHaveTextContent("/invoices");
  expect(filters.getByLabelText("Document type")).toHaveValue("sales_invoice");
});

it("renders an empty list and retries a failed list request", async () => {
  mocks.list
    .mockRejectedValueOnce(new Error("Service unavailable"))
    .mockResolvedValueOnce({
      data: [],
      next_cursor: null,
      prev_cursor: null,
    });
  renderBuilder("/invoices");
  expect(await screen.findByText("Service unavailable")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No data found")).toBeVisible();
});

function renderDetail(
  permissions: Parameters<typeof SalesDetailPage>[0]["permissions"],
  companyId = "C-1",
) {
  return render(detailTree(permissions, companyId));
}

function detailTree(
  permissions: Parameters<typeof SalesDetailPage>[0]["permissions"],
  companyId: string,
) {
  return (
    <MemoryRouter initialEntries={["/invoices/doc-1"]}>
      <Routes>
        <Route
          path="/invoices/:id"
          element={
            <SalesDetailPage
              key={companyId}
              permissions={permissions}
              companyId={companyId}
            />
          }
        />
        <Route
          path="/invoices/:id/edit"
          element={<p>Editing converted draft</p>}
        />
      </Routes>
    </MemoryRouter>
  );
}

it("updates open invoice payment amounts and status from refreshed details", async () => {
  const unpaidInvoice = {
    ...issuedDocument,
    paid_amount: "0.00",
    balance: "1180.00",
  };
  mocks.get.mockResolvedValue(unpaidInvoice);
  renderDetail(["sales.view"]);

  await screen.findByText("SI-2026-27-000001");
  const paymentStatus = screen.getByText("Payment Status", {
    selector: "dt",
  }).nextElementSibling;
  expect(paymentStatus).toHaveClass("invoice-payment-status", "unpaid");
  expect(
    screen.queryByRole("link", { name: "View receipts for this customer" }),
  ).not.toBeInTheDocument();
  const paid = screen.getByText("Paid", { selector: "dt" }).nextElementSibling;
  const balance = screen.getByText("Balance", {
    selector: "dt",
  }).nextElementSibling;
  expect(paymentStatus).toHaveTextContent("Unpaid");
  expect(paid).toHaveTextContent("₹ 0.00");
  expect(balance).toHaveTextContent("₹ 1,180.00");

  act(() => {
    window.dispatchEvent(
      new CustomEvent(salesDocumentUpdatedEventName, {
        detail: {
          companyId: "C-1",
          document: {
            ...unpaidInvoice,
            paid_amount: "500.00",
            balance: "680.00",
          },
        },
      }),
    );
  });
  expect(paymentStatus).toHaveTextContent("Partially paid");
  expect(paymentStatus).toHaveClass("invoice-payment-status", "partially-paid");
  expect(paid).toHaveTextContent("₹ 500.00");
  expect(balance).toHaveTextContent("₹ 680.00");

  act(() => {
    window.dispatchEvent(
      new CustomEvent(salesDocumentUpdatedEventName, {
        detail: {
          companyId: "C-1",
          document: {
            ...unpaidInvoice,
            paid_amount: "1180.00",
            balance: "0.00",
            status: "issued",
          },
        },
      }),
    );
  });
  expect(paymentStatus).toHaveTextContent("Paid");
  expect(paymentStatus).toHaveClass("invoice-payment-status", "paid");
  expect(paid).toHaveTextContent("₹ 1,180.00");
  expect(balance).toHaveTextContent("₹ 0.00");
});

it("disables receipt entry for draft invoices and prompts to issue first", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    status: "draft",
    paid_amount: "0.00",
    balance: "1180.00",
  });
  renderDetail(["sales.view", "payment.manage"]);

  const recordPayment = await screen.findByRole("button", {
    name: "Record Payment",
  });
  expect(recordPayment).toBeDisabled();
  expect(
    screen.getByText("Issue this invoice first to record a payment."),
  ).toBeVisible();
  expect(
    screen.queryByRole("dialog", { name: "Record Payment" }),
  ).not.toBeInTheDocument();
});

it("links to customer receipts when payment access is allowed", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    party_id: "party/customer 1",
  });
  renderDetail(["sales.view", "payment.view"]);

  const receiptsLink = await screen.findByRole("link", {
    name: "View receipts for this customer",
  });
  expect(screen.getByText("Party Name")).toBeVisible();
  expect(receiptsLink).toHaveClass("sx-btn", "sx-btn-secondary");
  expect(receiptsLink).toHaveAttribute(
    "href",
    "/money/receipts?party_id=party%2Fcustomer%201",
  );
});

it("uses the supplied eye icon for invoice list view details", async () => {
  mocks.list.mockResolvedValueOnce({
    data: [issuedDocument],
    next_cursor: null,
    prev_cursor: null,
  });
  renderSales("/invoices", null);

  const row = await screen.findByRole("row", {
    name: /SI-2026-27-000001/,
  });
  fireEvent.mouseEnter(
    within(row).getByRole("button", {
      name: "More actions for SI-2026-27-000001",
    }),
  );
  const viewDetails = await screen.findByRole("link", { name: "View Details" });
  expect(viewDetails.querySelector("svg path")).toBeInTheDocument();
  expect(viewDetails.querySelectorAll("svg circle")).toHaveLength(2);
});

it("shows email and WhatsApp output actions only for issued documents", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    party: {
      id: "party-1",
      display_name: "Customer",
      email: "owner@example.com",
    },
  });
  const issued = renderDetail(["output.view", "output.manage"]);
  await screen.findByText("SI-2026-27-000001");
  const shareMenu = screen
    .getByText("Share")
    .closest("details") as HTMLDetailsElement;
  fireEvent.mouseEnter(shareMenu);
  expect(shareMenu).toHaveAttribute("open");
  expect(screen.getByRole("button", { name: "Email document" })).toBeVisible();
  fireEvent.mouseLeave(shareMenu);
  expect(shareMenu).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("Share"));
  expect(shareMenu).toHaveAttribute("open");
  fireEvent.click(screen.getByText("Share"));
  expect(shareMenu).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("Share"));
  expect(shareMenu).toHaveAttribute("open");
  expect(screen.getByRole("button", { name: "Email document" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Share via WhatsApp" }),
  ).toBeVisible();

  issued.unmount();
  mocks.get.mockResolvedValue(draftDocument);
  renderDetail(["output.view", "output.manage"]);
  expect(await screen.findByRole("heading", { name: "Draft" })).toBeVisible();
  expect(screen.queryByText("Share")).not.toBeInTheDocument();
});

it("emails with default and override addresses and blocks double submit", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
    party: {
      id: "party-1",
      display_name: "Customer",
      email: "owner@example.com",
    },
  });
  let resolveEmail: ((value: unknown) => void) | undefined;
  mocks.email.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveEmail = resolve;
      }),
  );
  renderDetail(["output.manage"]);
  await screen.findByText("SI-2026-27-000001");
  fireEvent.click(screen.getByText("Share"));
  fireEvent.click(screen.getByRole("button", { name: "Email document" }));
  expect(
    within(screen.getByRole("dialog")).getByText("owner@example.com"),
  ).toBeVisible();
  const override = screen.getByLabelText("Email override");
  fireEvent.change(override, { target: { value: "override@" } });
  expect(
    screen.getByText("Enter an address in name@example.com format."),
  ).toBeVisible();
  fireEvent.change(override, { target: { value: "new@example.com" } });
  const send = screen.getByRole("button", { name: "Send email" });
  fireEvent.click(send);
  fireEvent.click(send);
  await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
  expect(mocks.email.mock.calls[0][2]).toEqual({ email: "new@example.com" });
  resolveEmail?.({ id: "share-1", channel: "email", status: "queued" });
  expect(await screen.findByText(/Queued delivery/)).toBeVisible();
});

it("requires a valid recipient before allowing an email send", async () => {
  mocks.get.mockResolvedValue(invoiceWithLines);
  mocks.sellerSettings.mockImplementation(async (path: string) => {
    if (path === "/api/v1/company") {
      return {
        data: {
          legal_name: "Example Company",
          gstin: "27AAAAA0000A1Z5",
          address: "1 Business Road",
          city: "Mumbai",
          state_code: "27",
          postal_code: "400001",
        },
      };
    }
    if (path === "/api/v1/company/seller-settings") {
      return { data: { seller_settings: {} } };
    }
    return { data: {} };
  });
  mocks.uploadGeneratedPdf.mockResolvedValue({
    id: "saved-invoice",
    emailSent: true,
  });
  renderDetail(["output.manage"]);
  await screen.findByText("SI-2026-27-000001");
  fireEvent.click(screen.getByText("Share"));
  fireEvent.click(screen.getByRole("button", { name: "Email document" }));

  const send = screen.getByRole("button", { name: "Send email" });
  expect(send).toBeDisabled();
  expect(
    screen.getByText(
      "Enter an email address; it will be used only if the customer has no saved email.",
    ),
  ).toBeVisible();

  fireEvent.change(screen.getByLabelText("Email override"), {
    target: { value: "recipient@example.com" },
  });
  expect(send).toBeEnabled();
  fireEvent.click(send);
  expect(
    await screen.findByText("Invoice emailed with the print-preview layout."),
  ).toBeVisible();
  expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
    "C-1",
    expect.any(Blob),
    "SI-2026-27-000001.pdf",
    "invoice",
    "doc-1",
    "recipient@example.com",
  );
  const [invoiceHtml] = mocks.generatePdfBlob.mock.calls[0] as [string];
  expect(invoiceHtml).toContain("Example Company");
  expect(invoiceHtml).toContain("TAX INVOICE");
  expect(mocks.email).not.toHaveBeenCalled();
});

it("emails an invoice to its saved recipient using the print-preview PDF", async () => {
  mocks.get.mockResolvedValue({
    ...invoiceWithLines,
    party: {
      id: "party-1",
      display_name: "Customer",
      email: "owner@example.com",
    },
  });
  mocks.sellerSettings.mockImplementation(async (path: string) => {
    if (path === "/api/v1/company") {
      return {
        data: {
          legal_name: "Example Company",
          gstin: "27AAAAA0000A1Z5",
          address: "1 Business Road",
          city: "Mumbai",
          state_code: "27",
          postal_code: "400001",
        },
      };
    }
    if (path === "/api/v1/company/seller-settings") {
      return { data: { seller_settings: {} } };
    }
    return { data: {} };
  });
  mocks.uploadGeneratedPdf.mockResolvedValue({
    id: "saved-invoice",
    emailSent: true,
  });
  renderDetail(["output.manage"]);
  await screen.findByText("SI-2026-27-000001");
  fireEvent.click(screen.getByText("Share"));
  fireEvent.click(screen.getByRole("button", { name: "Email document" }));

  expect(screen.getByLabelText("Email override")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Send email" }));
  expect(
    await screen.findByText("Invoice emailed with the print-preview layout."),
  ).toBeVisible();
  expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
    "C-1",
    expect.any(Blob),
    "SI-2026-27-000001.pdf",
    "invoice",
    "doc-1",
    undefined,
  );
  expect(mocks.email).not.toHaveBeenCalled();
});

it("shows email 409 and 429 paths without auto replay", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
    party: {
      id: "party-1",
      display_name: "Customer",
      email: "owner@example.com",
    },
  });
  mocks.email.mockRejectedValueOnce(
    new ApiError({ status: 409, message: "This send was already queued" }),
  );
  renderDetail(["output.manage"]);
  await screen.findByText("SI-2026-27-000001");
  fireEvent.click(screen.getByText("Share"));
  fireEvent.click(screen.getByRole("button", { name: "Email document" }));
  fireEvent.click(screen.getByRole("button", { name: "Send email" }));
  expect(await screen.findByText("This send was already queued")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Start a new send" }));
  mocks.email.mockRejectedValueOnce(
    new ApiError({ status: 429, message: "Slow down", retryAfterSeconds: 7 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Send email" }));
  expect(
    await screen.findByText("Retry available in 7 seconds."),
  ).toBeVisible();
  expect(mocks.email).toHaveBeenCalledTimes(2);
});

it("polls shares every 10 seconds and stops on sent", async () => {
  vi.useFakeTimers();
  try {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_type: "sales_quote",
      party: {
        id: "party-1",
        display_name: "Customer",
        email: "owner@example.com",
      },
    });
    mocks.email.mockResolvedValue({
      id: "share-1",
      channel: "email",
      status: "queued",
    });
    mocks.shares.mockResolvedValue({
      data: [{ id: "share-1", channel: "email", status: "sent" }],
      next_cursor: null,
      prev_cursor: null,
    });
    renderDetail(["output.manage"]);
    await act(async () => {
      await Promise.resolve();
    });
    mocks.shares.mockClear();
    fireEvent.click(screen.getByText("Share"));
    fireEvent.click(screen.getByRole("button", { name: "Email document" }));
    fireEvent.click(screen.getByRole("button", { name: "Send email" }));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => vi.advanceTimersByTime(9999));
    expect(mocks.shares).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.shares).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(30000));
    expect(mocks.shares).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it("validates WhatsApp links before opening", async () => {
  mocks.get.mockResolvedValue(issuedDocument);
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  renderDetail(["output.view"]);
  await screen.findByText("SI-2026-27-000001");
  fireEvent.click(screen.getByText("Share"));
  mocks.whatsapp.mockResolvedValueOnce({ url: "https://evil.example/" });
  fireEvent.click(screen.getByRole("button", { name: "Share via WhatsApp" }));
  expect(
    await screen.findByText("The server returned an invalid WhatsApp link."),
  ).toBeVisible();
  expect(open).not.toHaveBeenCalled();
  mocks.whatsapp.mockResolvedValueOnce({ url: "https://wa.me/919876543210" });
  fireEvent.click(screen.getByRole("button", { name: "Share via WhatsApp" }));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith(
      "https://wa.me/919876543210",
      "_blank",
      "noopener,noreferrer",
    ),
  );
  open.mockRestore();
});

it("shows masked cursor-paginated shares and permission matrix", async () => {
  mocks.get.mockResolvedValue(issuedDocument);
  mocks.shares.mockResolvedValueOnce({
    data: [
      {
        id: "s-1",
        channel: "email",
        recipient: "person@example.com",
        status: "sent",
        created_at: "2026-11-23T10:00:00Z",
      },
      {
        id: "s-2",
        channel: "whatsapp",
        phone: "919876543210",
        status: "queued",
        created_at: "2026-11-23T10:01:00Z",
      },
    ],
    next_cursor: "next-2",
    prev_cursor: null,
  });
  const view = renderDetail(["output.view"]);
  expect(await screen.findByText("p***@example.com")).toBeVisible();
  expect(screen.getByText("***10")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() =>
    expect(mocks.shares).toHaveBeenLastCalledWith(
      "C-1",
      "doc-1",
      "next-2",
      expect.any(AbortSignal),
    ),
  );

  view.unmount();
  renderDetail(["sales.view"]);
  await screen.findByText("SI-2026-27-000001");
  expect(screen.queryByText("Shares")).not.toBeInTheDocument();
  expect(screen.queryByText("Share")).not.toBeInTheDocument();
});

it.each([
  ["sales_quote", ["Convert to sales order"]],
  ["sales_order", ["Convert to tax invoice"]],
  ["delivery_challan", ["Convert to tax invoice"]],
  ["sales_invoice", []],
  ["sales_return", []],
  ["sales_credit_note", []],
])(
  "offers only valid targets for issued %s documents",
  async (type, targets) => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_type: type,
    });
    renderDetail(["sales.manage"]);
    await screen.findByText(issuedDocument.document_number ?? "");
    fireEvent.click(screen.getByText("Actions"));
    for (const target of targets) {
      expect(screen.getByRole("button", { name: target })).toBeVisible();
    }
    const allConversionActions = [
      "Convert to sales order",
      "Convert to delivery challan",
      "Convert to tax invoice",
      "Create return",
    ];
    for (const action of allConversionActions.filter(
      (action) => !targets.includes(action),
    )) {
      expect(
        screen.queryByRole("button", { name: action }),
      ).not.toBeInTheDocument();
    }
  },
);

it.each(["draft", "cancelled"])(
  "does not show conversion or cancellation actions for %s documents",
  async (status) => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_type: "sales_quote",
      status,
    });
    renderDetail(["sales.manage"]);
    await screen.findByRole("heading", {
      name: issuedDocument.document_number ?? "",
    });
    expect(screen.queryByText("Actions")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel Document" }),
    ).not.toBeInTheDocument();
  },
);

it("keeps historical delivery challans viewable but read-only", async () => {
  mocks.get.mockResolvedValue({
    ...draftDocument,
    document_type: "delivery_challan",
    document_number: "DC/26-27/000001",
  });
  renderBuilder("/invoices/doc-1/edit");

  expect(
    await screen.findByText("This historical delivery challan is read-only."),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "View document" }));
  expect(
    await screen.findByText("Delivery challan for Sample customer"),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Edit draft" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Issue Invoice" }),
  ).not.toBeInTheDocument();
});

it("does not allow cancelling a historical delivery challan", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "delivery_challan",
  });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));

  expect(
    screen.getByRole("button", { name: "Convert to tax invoice" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Cancel Document" }),
  ).not.toBeInTheDocument();
});

it("converts an issued sales order to a sales invoice", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_order",
    due_date: undefined,
  });
  mocks.convert.mockResolvedValue({
    ...draftDocument,
    id: "invoice-draft",
    document_type: "sales_invoice",
  });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(
    screen.getByRole("button", { name: "Convert to tax invoice" }),
  );
  const dueDateInput = screen.getByLabelText("Due date");
  expect(dueDateInput).toBeRequired();
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText("Enter a due date.")).toBeVisible();
  expect(mocks.convert).not.toHaveBeenCalled();
  fireEvent.change(dueDateInput, { target: { value: "2999-01-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));

  expect(await screen.findByText("Editing converted draft")).toBeVisible();
  expect(mocks.convert.mock.calls[0][2]).toMatchObject({
    document_type: "sales_invoice",
    due_date: "2999-01-01",
  });
});

it("reuses conversion keys only for identical network retries and opens the new draft", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
    lines: [
      {
        id: "line-1",
        variant_id: "variant-1",
        quantity: "2.000",
        unit_price: "10.00",
      },
    ],
  });
  mocks.convert
    .mockRejectedValueOnce(
      new ApiError({ kind: "network", message: "offline" }),
    )
    .mockRejectedValueOnce(
      new ApiError({ kind: "timeout", message: "timed out" }),
    )
    .mockResolvedValueOnce({ ...draftDocument, id: "new-draft" });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(
    screen.getByRole("button", { name: "Convert to sales order" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(
    await screen.findByText(
      "We couldn't connect to the service. Check your connection and try again.",
    ),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(
    await screen.findByText(
      "The request took too long to complete. Please try again.",
    ),
  ).toBeVisible();
  expect(mocks.convert.mock.calls[0][3]).toBe(mocks.convert.mock.calls[1][3]);
  fireEvent.change(screen.getByLabelText("Reference"), {
    target: { value: "Changed payload" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText("Editing converted draft")).toBeVisible();
  expect(mocks.convert.mock.calls[2][3]).not.toBe(
    mocks.convert.mock.calls[1][3],
  );
  expect(mocks.convert.mock.calls[2][2]).toMatchObject({
    document_type: "sales_order",
    reference: "Changed payload",
  });
  expect(mocks.convert.mock.calls[2][2]).not.toHaveProperty("lines");
});

it("offers a new conversion after 409 and blocks double submission", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
  });
  let resolveConversion: ((document: unknown) => void) | undefined;
  mocks.convert
    .mockRejectedValueOnce(
      new ApiError({ status: 409, message: "Already converted" }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConversion = resolve;
        }),
    );
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(
    screen.getByRole("button", { name: "Convert to sales order" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText("Already converted")).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "Start a new conversion" }),
  );
  const createDraft = screen.getByRole("button", { name: "Create draft" });
  fireEvent.click(createDraft);
  fireEvent.click(createDraft);
  await waitFor(() => expect(mocks.convert).toHaveBeenCalledTimes(2));
  expect(mocks.convert.mock.calls[1][3]).not.toBe(
    mocks.convert.mock.calls[0][3],
  );
  resolveConversion?.({ ...draftDocument, id: "new-draft" });
  expect(await screen.findByText("Editing converted draft")).toBeVisible();
});

it("shows conversion 429 countdown without replaying the request", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
  });
  mocks.convert.mockRejectedValueOnce(
    new ApiError({
      status: 429,
      message: "Too many conversion requests",
      retryAfterSeconds: 6,
    }),
  );
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(
    screen.getByRole("button", { name: "Convert to sales order" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(
    await screen.findByText("Retry available in 6 seconds."),
  ).toBeVisible();
  expect(mocks.convert).toHaveBeenCalledTimes(1);
});

it.each(["sales_invoice", "sales_quote", "sales_order"])(
  "confirms cancellation of issued %s and handles server refusal",
  async (documentType) => {
    mocks.get.mockResolvedValue({
      ...(documentType === "sales_invoice"
        ? unpaidIssuedInvoice
        : issuedDocument),
      document_type: documentType,
    });
    mocks.cancel.mockRejectedValueOnce(
      new ApiError({ status: 409, message: "The period is locked" }),
    );
    renderDetail(["sales.manage"]);
    await screen.findByText(issuedDocument.document_number ?? "");
    fireEvent.click(screen.getByText("Actions"));
    const isInvoice = documentType === "sales_invoice";
    fireEvent.click(
      screen.getByRole("button", {
        name: isInvoice ? "Cancel Invoice" : "Cancel Document",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: isInvoice ? "Cancel this invoice?" : "Cancel this document?",
    });
    expect(dialog).toHaveTextContent("number cannot be reused");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm cancellation" }),
    );
    expect(await screen.findByText(/The period is locked/)).toBeVisible();
    expect(dialog).toHaveTextContent("Latest server status: Issued");
    expect(mocks.cancel).toHaveBeenCalledWith("C-1", issuedDocument.id);
  },
);

it.each([
  [403, "Cancellation permission denied", "do not have permission"],
  [422, "Cancellation validation failed", "validation rules"],
  [429, "Too many cancellation requests", "rate-limited"],
])(
  "provides actionable guidance for cancellation HTTP %s errors",
  async (status, serverMessage, guidance) => {
    mocks.get.mockResolvedValue(unpaidIssuedInvoice);
    mocks.cancel.mockRejectedValueOnce(
      new ApiError({
        status,
        message: serverMessage,
        retryAfterSeconds: status === 429 ? 8 : undefined,
      }),
    );
    renderDetail(["sales.manage"]);
    await screen.findByText(issuedDocument.document_number ?? "");
    fireEvent.click(screen.getByText("Actions"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel Invoice" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm cancellation" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(guidance);
    expect(alert).toHaveTextContent(serverMessage);
    if (status === 429) expect(alert).toHaveTextContent("8 seconds");
    expect(alert).toHaveTextContent("Latest server status: Issued");
  },
);

it("marks an issued non-accounting document cancelled after confirmation", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
  });
  mocks.cancel.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_quote",
    status: "cancelled",
  });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(screen.getByRole("button", { name: "Cancel Document" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
  expect(await screen.findByText("Cancelled")).toBeVisible();
  expect(screen.queryByText("Actions")).not.toBeInTheDocument();
});

it("shows a cancellation success message on the invoice detail page", async () => {
  mocks.get.mockResolvedValue(unpaidIssuedInvoice);
  mocks.cancel.mockResolvedValue({
    ...issuedDocument,
    status: "cancelled",
  });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(screen.getByRole("button", { name: "Cancel Invoice" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

  expect(
    await screen.findByText(
      "Invoice SI-2026-27-000001 cancelled successfully.",
    ),
  ).toHaveAttribute("role", "status");
  expect(screen.getByText("Cancelled")).toBeVisible();
  expect(screen.queryByText("Actions")).not.toBeInTheDocument();
});

it("reconciles an interrupted cancellation without requiring a page refresh", async () => {
  const cancelledInvoice = {
    ...issuedDocument,
    status: "cancelled" as const,
  };
  mocks.get
    .mockResolvedValueOnce(unpaidIssuedInvoice)
    .mockRejectedValueOnce(new Error("Status service temporarily unavailable"))
    .mockResolvedValueOnce(cancelledInvoice);
  mocks.cancel.mockRejectedValueOnce(
    new ApiError({
      status: 0,
      kind: "timeout",
      message: "The cancellation request timed out.",
    }),
  );
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(screen.getByRole("button", { name: "Cancel Invoice" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

  const dialog = screen.getByRole("dialog", { name: "Cancel this invoice?" });
  expect(
    await within(dialog).findByRole("button", {
      name: "Check document status",
    }),
  ).toBeVisible();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Check document status" }),
  );

  expect(
    await screen.findByText(
      "Cancellation confirmed. Invoice SI-2026-27-000001 is now cancelled.",
    ),
  ).toHaveAttribute("role", "status");
  expect(screen.getByText("Cancelled")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("offers invoice cancellation without credit note actions", async () => {
  mocks.get.mockResolvedValue(unpaidIssuedInvoice);
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  expect(screen.getByRole("button", { name: "Cancel Invoice" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Create credit note" }),
  ).not.toBeInTheDocument();

  cleanup();
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    document_type: "sales_return",
    source_document_id: "invoice-source",
  });
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  expect(
    screen.queryByRole("button", { name: "Cancel Invoice" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Issued returns cannot be cancelled.")).toBeVisible();
  expect(screen.queryByText(/credit note/i)).not.toBeInTheDocument();
});

it.each([
  ["partially paid", "500.00", "680.00"],
  ["fully paid", "0.00", "1180.00"],
])(
  "hides invoice cancellation for %s invoices",
  async (_status, balance, paid) => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      balance,
      paid_amount: paid,
    });
    renderDetail(["sales.manage"]);
    await screen.findByText(issuedDocument.document_number ?? "");
    fireEvent.click(screen.getByText("Actions"));

    expect(
      screen.queryByRole("button", { name: "Cancel Invoice" }),
    ).not.toBeInTheDocument();
    expect(mocks.cancel).not.toHaveBeenCalled();
  },
);

it("renders relationship links only when the API supplies related documents", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    source_document_id: "source-1",
    derived_documents: [{ id: "derived-1", document_number: "SI-DERIVED" }],
  });
  renderDetail(["sales.view"]);
  expect(
    await screen.findByRole("heading", { name: "Related documents" }),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "source-1" })).toHaveAttribute(
    "href",
    "/invoices/source-1",
  );
  expect(screen.getByRole("link", { name: "SI-DERIVED" })).toBeVisible();
});

it("clears the sales list rows when the company-scoped page is replaced", async () => {
  const listTree = (companyId: string) => (
    <MemoryRouter initialEntries={["/invoices"]}>
      <Routes>
        <Route
          path="/invoices"
          element={
            <SalesListPage
              key={companyId}
              permissions={["sales.view"]}
              companyId={companyId}
            />
          }
        />
      </Routes>
    </MemoryRouter>
  );
  mocks.list
    .mockResolvedValueOnce({
      data: [issuedDocument],
      next_cursor: null,
      prev_cursor: null,
    })
    .mockImplementationOnce(() => new Promise(() => undefined));
  const { rerender } = render(listTree("C-1"));
  expect(
    await screen.findByRole("link", {
      name: `Open ${issuedDocument.document_number} details`,
    }),
  ).toBeVisible();
  rerender(listTree("C-2"));
  expect(await screen.findByText("Loading invoices.")).toBeVisible();
  expect(
    screen.queryByRole("link", { name: issuedDocument.document_number ?? "" }),
  ).not.toBeInTheDocument();
});

it("clears unsaved sales builder fields when the company changes", async () => {
  const builderTree = (companyId: string) => (
    <MemoryRouter initialEntries={["/invoices/new?type=sales_invoice"]}>
      <Routes>
        <Route
          path="/invoices/new"
          element={
            <SalesBuilderPage
              key={companyId}
              permissions={["sales.manage"]}
              companyId={companyId}
            />
          }
        />
      </Routes>
    </MemoryRouter>
  );
  const { rerender } = render(builderTree("C-1"));
  await screen.findByLabelText("Notes");
  fireEvent.change(screen.getByLabelText("Notes"), {
    target: { value: "Private draft note" },
  });
  rerender(builderTree("C-2"));
  await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue(""));
});

it("aborts pending share polling and clears share state on company switch", async () => {
  vi.useFakeTimers();
  try {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_type: "sales_quote",
      party: {
        ...issuedDocument.party,
        email: "owner@example.com",
      },
    });
    mocks.email.mockResolvedValue({
      id: "share-queued",
      channel: "email",
      status: "queued",
    });
    let pollSignal: AbortSignal | undefined;
    mocks.shares.mockImplementation(
      (_company: string, _id: string, _cursor: string, signal: AbortSignal) => {
        pollSignal = signal;
        return new Promise(() => undefined);
      },
    );
    const { rerender } = render(detailTree(["output.manage"], "C-1"));
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByText("Share"));
    fireEvent.click(screen.getByRole("button", { name: "Email document" }));
    fireEvent.click(screen.getByRole("button", { name: "Send email" }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mocks.email).toHaveBeenCalledOnce();
    expect(screen.getByText("Email queued.")).toBeVisible();
    act(() => vi.advanceTimersByTime(10000));
    await act(async () => {
      await Promise.resolve();
    });
    expect(pollSignal).toBeDefined();
    expect(pollSignal?.aborted).toBe(false);
    rerender(detailTree(["output.manage"], "C-2"));
    expect(pollSignal?.aborted).toBe(true);
    act(() => vi.advanceTimersByTime(30000));
    expect(mocks.shares).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
