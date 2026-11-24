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
import {
  SalesBuilderPage,
  SalesDetailPage,
  SalesListPage,
} from "../features/sales/SalesPages";
import type { SalesDocument } from "../features/sales/salesDataSource";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  deleteDraft: vi.fn(),
  issue: vi.fn(),
  convert: vi.fn(),
  cancel: vi.fn(),
  listOpenFinancialYears: vi.fn(),
  listWarehouses: vi.fn(),
  listProducts: vi.fn(),
  listVariants: vi.fn(),
  downloadPdf: vi.fn(),
  shares: vi.fn(),
  email: vi.fn(),
  whatsapp: vi.fn(),
  partyList: vi.fn(),
  keyCounter: 0,
}));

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

it("surfaces party lookup failures in the builder", async () => {
  mocks.partyList.mockRejectedValueOnce(new Error("Party service unavailable"));
  renderBuilder();
  expect(await screen.findByText("Party service unavailable")).toBeVisible();
});

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: vi.fn(async () => ({
    list: mocks.partyList,
  })),
}));

vi.mock("../features/masters/productDataSource", () => ({
  getProductDataSource: vi.fn(async () => ({
    list: mocks.listProducts,
  })),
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

function renderSales(initialEntry: string, page: ReactNode, companyId = "C-1") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationOutput />
      <Routes>
        <Route
          path="/sales/documents"
          element={
            <SalesListPage
              permissions={["sales.view", "sales.manage"]}
              companyId={companyId}
            />
          }
        />
        <Route
          path="/sales/documents/new"
          element={
            <SalesBuilderPage
              permissions={["sales.manage"]}
              companyId={companyId}
            />
          }
        />
        <Route
          path="/sales/documents/:id/edit"
          element={
            <SalesBuilderPage
              permissions={["sales.manage"]}
              companyId={companyId}
            />
          }
        />
        <Route
          path="/sales/documents/:id"
          element={
            <SalesDetailPage
              permissions={["sales.view", "sales.manage", "output.view"]}
              companyId={companyId}
            />
          }
        />
      </Routes>
      {page}
    </MemoryRouter>,
  );
}

function renderBuilder(
  initialEntry = "/sales/documents/new?type=sales_invoice",
  companyId = "C-1",
) {
  return renderSales(initialEntry, null, companyId);
}

beforeEach(() => {
  [
    mocks.list,
    mocks.get,
    mocks.create,
    mocks.update,
    mocks.deleteDraft,
    mocks.issue,
    mocks.convert,
    mocks.cancel,
    mocks.listOpenFinancialYears,
    mocks.listWarehouses,
    mocks.listProducts,
    mocks.listVariants,
    mocks.downloadPdf,
    mocks.shares,
    mocks.email,
    mocks.whatsapp,
    mocks.partyList,
  ].forEach((mock) => mock.mockReset());
  mocks.keyCounter = 0;
  mocks.list.mockResolvedValue({
    data: [issuedDocument],
    next_cursor: "cursor-2",
    prev_cursor: null,
  });
  mocks.get.mockResolvedValue(issuedDocument);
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
  mocks.listProducts.mockResolvedValue({
    data: [
      {
        id: "product-id-1",
        type: "product",
        name: "Notebook product",
        sku: "NB-P",
        unit_id: "unit-1",
        hsn_sac_code_id: "hsn-1",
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
        tax_rate_id: "gst-1",
        tracking_mode: "batch",
        is_active: true,
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 3,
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
      };
      return byProduct[productId] ?? [];
    },
  );
  mocks.downloadPdf.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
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
  it("renders list totals, filters, and cursor navigation", async () => {
    renderBuilder("/sales/documents");
    expect(await screen.findByText("SI-2026-27-000001")).toBeVisible();
    expect(screen.getByText("₹ 1,180.00")).toBeVisible();
    expect(screen.getAllByText("Issued").length).toBeGreaterThan(0);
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
    fireEvent.change(screen.getByLabelText("Status"), {
      target: { value: "issued" },
    });
    fireEvent.change(screen.getByLabelText(/Party/), {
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

  it("aborts pending list work when the company changes", async () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/sales/documents"]}>
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    const firstSignal = mocks.list.mock.calls[0][2] as AbortSignal;
    rerender(
      <MemoryRouter initialEntries={["/sales/documents"]}>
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

  it("aborts variant lookup when the builder company changes", async () => {
    const renderForCompany = (companyId: string) => (
      <MemoryRouter
        initialEntries={["/sales/documents/new?type=sales_invoice"]}
      >
        <Routes>
          <Route
            path="/sales/documents/new"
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
    const { rerender } = render(renderForCompany("C-1"));
    await screen.findByRole("option", { name: "Notebook product" });
    fireEvent.change(screen.getByLabelText("Product"), {
      target: { value: "product-id-1" },
    });
    await waitFor(() =>
      expect(mocks.listVariants).toHaveBeenCalledWith(
        "C-1",
        "product-id-1",
        expect.any(AbortSignal),
      ),
    );
    const firstSignal = mocks.listVariants.mock.calls[0][2] as AbortSignal;
    rerender(renderForCompany("C-2"));
    await waitFor(() =>
      expect(mocks.listVariants).toHaveBeenCalledWith(
        "C-2",
        "product-id-1",
        expect.any(AbortSignal),
      ),
    );
    expect(firstSignal.aborted).toBe(true);
  });

  it("renders server detail totals and offers draft-only controls", async () => {
    mocks.get
      .mockResolvedValueOnce(issuedDocument)
      .mockResolvedValueOnce(draftDocument);
    const firstRender = render(
      <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
        <Routes>
          <Route
            path="/sales/documents/:id"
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
      await screen.findByText("Amounts are calculated by the server."),
    ).toBeVisible();
    expect(screen.getByText("₹ 1,180.00")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Edit draft" }),
    ).not.toBeInTheDocument();
    firstRender.unmount();
    mocks.get.mockResolvedValue(draftDocument);
    render(
      <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
        <Routes>
          <Route
            path="/sales/documents/:id"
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
      await screen.findByRole("button", { name: "Edit draft" }),
    ).toBeVisible();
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
      <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
        <Routes>
          <Route
            path="/sales/documents/:id"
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
      <MemoryRouter initialEntries={["/sales/documents"]}>
        <SalesListPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No sales documents")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "New document" }),
    ).not.toBeInTheDocument();
  });

  it("explains when there is no open financial year", async () => {
    mocks.listOpenFinancialYears.mockResolvedValue([]);
    renderBuilder();
    expect(
      await screen.findByText(/No OPEN financial year is available/),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeVisible();
  });

  it("loads financial years even when the warehouse lookup fails", async () => {
    mocks.listWarehouses.mockRejectedValue(
      new Error("Warehouse lookup failed"),
    );
    renderBuilder();
    expect(
      await screen.findByRole("option", { name: "2026-27" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Financial year")).toHaveValue("fy-1");
    expect(await screen.findByText("Warehouse lookup failed")).toBeVisible();
  });

  it("shows all available document statuses and a new-document action only with manage", async () => {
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
      <MemoryRouter initialEntries={["/sales/documents"]}>
        <SalesListPage
          permissions={["sales.view", "sales.manage"]}
          companyId="C-1"
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Draft")).toBeVisible();
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "New document" })).toBeVisible();
  });

  it("renders issued detail output and server-snapshot line values", async () => {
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
    const createUrl = vi.fn(() => "blob:test-sales-pdf");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createUrl,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeUrl,
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(
      <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
        <Routes>
          <Route
            path="/sales/documents/:id"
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
    await waitFor(() =>
      expect(mocks.downloadPdf).toHaveBeenCalledWith("C-1", "doc-1"),
    );
    expect(createUrl).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith("blob:test-sales-pdf");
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
      totals: { subtotal: "12.30", tax_total: 1, missing: undefined },
    });
    renderBuilder("/sales/documents/doc-1");
    expect(await screen.findByRole("heading", { name: "Draft" })).toBeVisible();
    expect(screen.getByText("party-1")).toBeVisible();
    expect(screen.getByText("Manual item")).toBeVisible();
    expect(screen.getByText("variant-fallback")).toBeVisible();
    expect(
      screen.getAllByText("Line", { selector: "td" }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("—", { selector: "td" }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("25.00")).toBeVisible();
    expect(screen.getByText("₹ 12.30")).toBeVisible();
    expect(screen.getByText("tax total").parentElement).toHaveTextContent("1");
    expect(screen.queryByText("Reference:")).not.toBeInTheDocument();
    expect(screen.queryByText("Notes:")).not.toBeInTheDocument();
  });

  it("renders the not-found detail fallback when no document is returned", async () => {
    mocks.get.mockResolvedValue(null);
    render(
      <MemoryRouter initialEntries={["/sales/documents/missing"]}>
        <Routes>
          <Route
            path="/sales/documents/:id"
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

  it("renders the estimate without tax and replaces it with server totals after save", async () => {
    renderBuilder();
    expect(await screen.findByText("Estimate before tax")).toBeVisible();
    expect(
      screen.queryByText(/CGST|SGST|IGST|tax split/i),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "50.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Calculated by the server")).toBeVisible();
    expect(screen.getAllByText("₹ 50.00").length).toBeGreaterThan(0);
    expect(mocks.create).toHaveBeenCalledWith(
      "C-1",
      expect.objectContaining({ party_id: "party-1", place_of_supply: "27" }),
      expect.stringMatching(/^key/),
    );
  });

  it("adds, removes, duplicates lines, and enforces the 100-line cap", async () => {
    renderBuilder();
    await screen.findByText("Line 1");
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

  it("blocks tracked variants and requires a warehouse for product invoice lines only", async () => {
    renderBuilder();
    const productPicker = await screen.findByLabelText("Product");
    await screen.findByRole("option", { name: "Tracked product" });
    fireEvent.change(productPicker, {
      target: { value: "tracked-product-id" },
    });
    const variantPicker = screen.getByLabelText("Variant");
    await screen.findByRole("option", { name: /Tracked item/ });
    fireEvent.change(variantPicker, { target: { value: "tracked-1" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Batch- or serial-tracked variants are not supported in the builder.",
    );
    expect(variantPicker).toHaveValue("");
    fireEvent.change(productPicker, { target: { value: "product-id-1" } });
    await screen.findByRole("option", { name: "Notebook · NB-1" });
    fireEvent.change(variantPicker, { target: { value: "product-1" } });
    const warehouse = await screen.findByLabelText("Warehouse");
    expect(warehouse).toBeRequired();
    fireEvent.change(productPicker, { target: { value: "service-id-1" } });
    await screen.findByRole("option", { name: /Consulting/ });
    fireEvent.change(variantPicker, { target: { value: "service-1" } });
    expect(screen.queryByLabelText("Warehouse")).not.toBeInTheDocument();
  });

  it("keeps a chosen variant selected", async () => {
    renderBuilder();
    const productPicker = await screen.findByLabelText("Product");
    fireEvent.change(productPicker, {
      target: { value: "product-id-1" },
    });
    const variantPicker = screen.getByLabelText("Variant");
    await screen.findByRole("option", { name: "Notebook · NB-1" });
    fireEvent.change(variantPicker, { target: { value: "product-1" } });
    expect(variantPicker).toHaveValue("product-1");
  });

  it("keeps a previously saved tracked line read-only", async () => {
    mocks.get.mockResolvedValue({
      ...draftDocument,
      lines: [
        {
          id: "line-1",
          variant_id: "tracked-1",
          variant: { product_id: "tracked-product-id" },
          quantity: "1.000",
          unit_price: "10.00",
        },
      ],
    });
    renderBuilder("/sales/documents/doc-1/edit");
    const quantity = await screen.findByLabelText("Quantity");
    await screen.findByText("Tracked line is read-only.");
    expect(quantity).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText(
        "Batch- or serial-tracked variants are not supported in the builder.",
        { selector: "p" },
      ),
    ).toBeVisible();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows a required warehouse for product lines on a return", async () => {
    renderBuilder("/sales/documents/new?type=sales_return");
    const productPicker = await screen.findByLabelText("Product");
    await screen.findByRole("option", { name: "Notebook product" });
    fireEvent.change(productPicker, {
      target: { value: "product-id-1" },
    });
    const variantPicker = await screen.findByLabelText("Variant");
    await screen.findByRole("option", { name: "Notebook · NB-1" });
    fireEvent.change(variantPicker, { target: { value: "product-1" } });
    expect(await screen.findByLabelText(/Warehouse/)).toBeRequired();
  });

  it("marks server totals stale after changing a saved draft", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    mocks.update.mockResolvedValue({
      ...draftDocument,
      totals: {
        subtotal: "100.00",
        discount_total: "0.00",
        taxable_value: "100.00",
        grand_total: "109.00",
      },
    });
    renderBuilder("/sales/documents/doc-1/edit");
    await screen.findByRole("button", { name: "Save changes" });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Calculated by the server");
    fireEvent.change(screen.getByLabelText(/Notes/), {
      target: { value: "Updated note" },
    });
    expect(screen.getByText("Out of date. Save to recalculate.")).toBeVisible();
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
    await screen.findByText("Estimate before tax");
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("offline")).toBeVisible();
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
            warehouse_id: ["Warehouse is required"],
            lines: ["At least one line is required"],
            "lines.0": ["Line is invalid"],
            "lines.0.variant_id": ["Variant is required"],
            "lines.0.description": ["Description is invalid"],
            "lines.0.quantity": ["Quantity is invalid"],
            "lines.0.unit_price": ["Price is invalid"],
            "lines.0.discount_percent": ["Discount is invalid"],
            "lines.0.tax_rate_id": ["Tax rate is invalid"],
            "lines.0.cess_rate_id": ["Cess rate is invalid"],
          },
        }),
      )
      .mockRejectedValueOnce(new ApiError({ status: 409, message: "Conflict" }))
      .mockResolvedValueOnce(draftDocument);
    renderBuilder();
    await screen.findByText("Estimate before tax");
    fireEvent.change(screen.getByLabelText(/Party/), {
      target: { value: "party-1" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Financial year is required")).toBeVisible();
    expect(screen.getByText("Party is required")).toBeVisible();
    expect(screen.getByText("At least one line is required")).toBeVisible();
    expect(screen.getByText("Variant is required")).toBeVisible();
    expect(screen.getByText("Line is invalid")).toBeVisible();
    expect(screen.getByText("Description is invalid")).toBeVisible();
    expect(await screen.findByText("Quantity is invalid")).toBeVisible();
    expect(screen.getByText("Price is invalid")).toBeVisible();
    expect(screen.getByText("Discount is invalid")).toBeVisible();
    expect(screen.getByText("Tax rate is invalid")).toBeVisible();
    expect(screen.getByText("Cess rate is invalid")).toBeVisible();
    const productPicker = screen.getByLabelText("Product");
    await screen.findByRole("option", { name: "Notebook product" });
    fireEvent.change(productPicker, {
      target: { value: "product-id-1" },
    });
    await screen.findByRole("option", { name: "Notebook · NB-1" });
    fireEvent.change(screen.getByLabelText(/Variant/), {
      target: { value: "product-1" },
    });
    expect(await screen.findByLabelText(/Warehouse/)).toBeRequired();
    expect(screen.getByText("Warehouse is required")).toBeVisible();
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
      await screen.findByText("Estimate before tax");
      fireEvent.change(screen.getByLabelText(/Party/), {
        target: { value: "party-1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    },
  );

  it("confirms issue and delete draft actions", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/sales/documents/doc-1/edit");
    expect(await screen.findByRole("button", { name: "Issue" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining("Issuing assigns a document number"),
    );
    await waitFor(() =>
      expect(mocks.issue).toHaveBeenCalledWith("C-1", "doc-1"),
    );
    expect(window.confirm).toHaveBeenCalledTimes(1);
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

  it("shows zero server totals when a saved draft has no totals", async () => {
    mocks.get.mockResolvedValue({ ...draftDocument, totals: undefined });
    renderBuilder("/sales/documents/doc-1/edit");
    await screen.findByText("Calculated by the server");
    expect(screen.getAllByText("₹ 0.00")).toHaveLength(3);
  });

  it("returns to the document list when cancelling the builder", async () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent(
      "/sales/documents",
    );
  });

  it("confirms and deletes a draft when the user approves", async () => {
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/sales/documents/doc-1/edit");
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete draft" }),
    );
    expect(window.confirm).toHaveBeenCalledWith("Delete this draft?");
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("C-1", "doc-1"),
    );
  });

  it("cancels issue/delete when confirmation is declined", async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    mocks.get.mockResolvedValue(draftDocument);
    renderBuilder("/sales/documents/doc-1/edit");
    fireEvent.click(await screen.findByRole("button", { name: "Issue" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
  });

  it("shows a read-only state when a non-draft is opened through the edit URL", async () => {
    mocks.get.mockResolvedValue(issuedDocument);
    renderBuilder("/sales/documents/doc-1/edit");
    expect(await screen.findByText(/not a draft.*read-only/i)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Save changes" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Party")).not.toBeInTheDocument();
  });

  it("fails closed for missing sales.manage permission", () => {
    render(
      <MemoryRouter
        initialEntries={["/sales/documents/new?type=sales_invoice"]}
      >
        <SalesBuilderPage permissions={["sales.view"]} companyId="C-1" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You do not have access",
    );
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
    "/sales/documents?document_type=sales_order&status=issued&party_id=party-1&from_date=2026-01-01&to_date=2026-12-31",
  );
  expect(await screen.findByText("Draft")).toBeVisible();
  expect(screen.getByText("Party party-1")).toBeVisible();
  expect(screen.getByText("—")).toBeVisible();
  expect(screen.getByText("₹ 0.00")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Document type"), {
    target: { value: "all" },
  });
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "all" },
  });
  fireEvent.change(screen.getByLabelText(/Party/), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("From date"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("To date"), {
    target: { value: "" },
  });
  await waitFor(() =>
    expect(mocks.list).toHaveBeenLastCalledWith(
      "C-1",
      expect.objectContaining({
        document_type: "all",
        status: "all",
        party_id: undefined,
        from_date: undefined,
        to_date: undefined,
      }),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "New document" }));
  expect(screen.getByLabelText("Current route")).toHaveTextContent(
    "/sales/documents/new?type=sales_invoice",
  );
});

it("renders an empty list and retries a failed list request", async () => {
  mocks.list
    .mockRejectedValueOnce(new Error("Service unavailable"))
    .mockResolvedValueOnce({
      data: [],
      next_cursor: null,
      prev_cursor: null,
    });
  renderBuilder("/sales/documents");
  expect(
    await screen.findByText("Documents could not be loaded"),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No sales documents")).toBeVisible();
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
    <MemoryRouter initialEntries={["/sales/documents/doc-1"]}>
      <Routes>
        <Route
          path="/sales/documents/:id"
          element={
            <SalesDetailPage
              key={companyId}
              permissions={permissions}
              companyId={companyId}
            />
          }
        />
        <Route
          path="/sales/documents/:id/edit"
          element={<p>Editing converted draft</p>}
        />
      </Routes>
    </MemoryRouter>
  );
}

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
  fireEvent.click(screen.getByText("Share"));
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
  expect(screen.getByText("owner@example.com")).toBeVisible();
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

it("shows email 409 and 429 paths without auto replay", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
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
  mocks.get.mockResolvedValue(issuedDocument);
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
  vi.useRealTimers();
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
  ["sales_order", ["Convert to delivery challan", "Convert to sales invoice"]],
  ["delivery_challan", ["Convert to sales invoice"]],
  ["sales_invoice", ["Create return", "Create credit note"]],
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
      "Convert to sales invoice",
      "Create return",
      "Create credit note",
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
      screen.queryByRole("button", { name: "Cancel document" }),
    ).not.toBeInTheDocument();
  },
);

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
  expect(await screen.findByText("offline")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText("timed out")).toBeVisible();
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

it("validates partial return quantity and maps server line errors", async () => {
  mocks.get.mockResolvedValue({
    ...issuedDocument,
    lines: [
      {
        id: "line-1",
        variant_id: "variant-1",
        variant: { name: "Notebook" },
        quantity: "3.000",
        remaining_quantity: "2.500",
        unit_price: "10.00",
      },
    ],
  });
  mocks.convert.mockRejectedValueOnce(
    new ApiError({
      status: 422,
      message: "Return quantity exceeds remaining amount",
      errors: { "lines.0.quantity": ["Exceeds remaining quantity"] },
    }),
  );
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  fireEvent.click(screen.getByRole("button", { name: "Create return" }));
  expect(screen.getByText(/source quantity 2.500/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(
    await screen.findByText(
      "Choose at least one line with a positive quantity.",
    ),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText("Quantity for line 1"), {
    target: { value: "2.5001" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText(/up to three decimals/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Quantity for line 1"), {
    target: { value: "1.250" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByText("Exceeds remaining quantity")).toBeVisible();
  expect(mocks.convert.mock.calls[0][2]).toEqual({
    document_type: "sales_return",
    document_date: issuedDocument.document_date,
    lines: [{ variant_id: "variant-1", quantity: "1.250" }],
  });
  expect(screen.getByLabelText("Quantity for line 1")).toHaveValue(1.25);
});

it.each(["sales_quote", "sales_order", "delivery_challan"])(
  "confirms cancellation of issued %s and handles server refusal",
  async (documentType) => {
    mocks.get.mockResolvedValue({
      ...issuedDocument,
      document_type: documentType,
    });
    mocks.cancel.mockRejectedValueOnce(
      new ApiError({ status: 409, message: "The period is locked" }),
    );
    renderDetail(["sales.manage"]);
    await screen.findByText(issuedDocument.document_number ?? "");
    fireEvent.click(screen.getByText("Actions"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel document" }));
    const dialog = screen.getByRole("dialog", {
      name: "Cancel this document?",
    });
    expect(dialog).toHaveTextContent("number will not be reused");
    expect(dialog).toHaveTextContent("cannot be edited or issued again");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm cancellation" }),
    );
    expect(await screen.findByText("The period is locked")).toBeVisible();
    expect(mocks.cancel).toHaveBeenCalledWith("C-1", issuedDocument.id);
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
  fireEvent.click(screen.getByRole("button", { name: "Cancel document" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
  expect(await screen.findByText("Cancelled")).toBeVisible();
  expect(screen.queryByText("Actions")).not.toBeInTheDocument();
});

it("hides cancel for invoices and returns and points to credit notes", async () => {
  mocks.get.mockResolvedValue(issuedDocument);
  renderDetail(["sales.manage"]);
  await screen.findByText(issuedDocument.document_number ?? "");
  fireEvent.click(screen.getByText("Actions"));
  expect(
    screen.queryByRole("button", { name: "Cancel document" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Create a credit note instead/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Create credit note" }),
  ).toBeVisible();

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
    screen.queryByRole("button", { name: "Cancel document" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/Create a credit note from the original invoice/),
  ).toBeVisible();
});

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
    "/sales/documents/source-1",
  );
  expect(screen.getByRole("link", { name: "SI-DERIVED" })).toBeVisible();
});

it("clears the sales list rows when the company-scoped page is replaced", async () => {
  const listTree = (companyId: string) => (
    <MemoryRouter initialEntries={["/sales/documents"]}>
      <Routes>
        <Route
          path="/sales/documents"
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
      name: issuedDocument.document_number ?? "",
    }),
  ).toBeVisible();
  rerender(listTree("C-2"));
  expect(await screen.findByText("Loading documents…")).toBeVisible();
  expect(
    screen.queryByRole("link", { name: issuedDocument.document_number ?? "" }),
  ).not.toBeInTheDocument();
});

it("clears unsaved sales builder fields when the company changes", async () => {
  const builderTree = (companyId: string) => (
    <MemoryRouter initialEntries={["/sales/documents/new?type=sales_invoice"]}>
      <Routes>
        <Route
          path="/sales/documents/new"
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
  mocks.get.mockResolvedValue(issuedDocument);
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
  });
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
  vi.useRealTimers();
});
