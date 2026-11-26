import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  productInputSchema,
  productSchema,
  productVariantInputSchema,
} from "../shared/api/masterSchemas.mjs";
import {
  getProductDataSource,
  isProductMockMode,
  RealProductDataSource,
  type Product,
  type ProductInput,
} from "../features/masters/productDataSource";
import {
  MockProductDataSource,
  resetProductMockData,
} from "../features/masters/productMockDataSource";
import {
  ProductDetailPage,
  ProductFormPage,
  ProductListPage,
} from "../features/masters/ProductPages";
import { resetReferenceMockData } from "../features/masters/referenceMockDataSource";

const product: Product = {
  id: "product-1",
  type: "product",
  name: "ZZ-TEST Notebook",
  sku: "ZZ-TEST-NOTEBOOK",
  unit_id: "mock-unit-1",
  hsn_sac_code_id: "mock-code-1",
  tax_rate_id: "mock-rate-1",
  is_active: true,
  tracking_mode: "batch",
  description: "Test item",
  variants_count: 2,
};
const defaultVariant = {
  id: "variant-1",
  name: "Large",
  sku: "ZZ-TEST-NOTEBOOK-L",
  barcode: null,
  attributes: { size: "L" },
  is_default: true,
  is_active: true,
};
const secondVariant = {
  id: "variant-2",
  name: "Small",
  sku: "ZZ-TEST-NOTEBOOK-S",
  barcode: "123456",
  attributes: { size: "S" },
  is_default: false,
  is_active: true,
};
const paginator = <T,>(data: T[], current_page = 1, last_page = 1) => ({
  data,
  current_page,
  last_page,
  per_page: 25,
  total: data.length,
});

function jsonResponse(
  status: number,
  body: unknown,
  headers: HeadersInit = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...Object.fromEntries(new Headers(headers)),
    },
  });
}

function installFetch(responses: Array<Response | (() => Promise<Response>)>) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const response = responses.shift();
    if (!response) throw new Error("No mocked response remains.");
    return typeof response === "function" ? response() : response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function inputWithVariant(overrides: Partial<ProductInput> = {}): ProductInput {
  return {
    type: "product",
    name: "ZZ-TEST Notebook",
    sku: "ZZ-TEST-NOTEBOOK",
    unit_id: "mock-unit-1",
    hsn_sac_code_id: "mock-code-1",
    tax_rate_id: "mock-rate-1",
    tracking_mode: "none",
    variants: [
      {
        name: "Large",
        attributes: { size: "L" },
        is_default: true,
      },
    ],
    ...overrides,
  };
}

function renderList(
  permissions: ("product.view" | "product.manage")[] = [
    "product.view",
    "product.manage",
  ],
) {
  return render(
    <MemoryRouter initialEntries={["/masters/items"]}>
      <Routes>
        <Route
          path="/masters/items"
          element={
            <ProductListPage permissions={permissions} companyId="company-1" />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function renderItemRoutes(
  initialEntry: string,
  permissions: ("product.view" | "product.manage")[] = [
    "product.view",
    "product.manage",
  ],
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/masters/items"
          element={
            <ProductListPage permissions={permissions} companyId="company-1" />
          }
        />
        <Route
          path="/masters/items/new"
          element={
            <ProductFormPage permissions={permissions} companyId="company-1" />
          }
        />
        <Route
          path="/masters/items/:id/edit"
          element={
            <ProductFormPage permissions={permissions} companyId="company-1" />
          }
        />
        <Route
          path="/masters/items/:id"
          element={
            <ProductDetailPage
              permissions={permissions}
              companyId="company-1"
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.setItem("finance-crm:token", "test-token");
  vi.stubEnv("VITE_USE_MOCK_API", "false");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

describe("product schemas", () => {
  it.each([
    ["valid product and exactly one default variant", inputWithVariant(), true],
    [
      "service with no stock tracking",
      inputWithVariant({
        type: "service",
        tracking_mode: "none",
        variants: [],
      }),
      true,
    ],
    [
      "service cannot use stock tracking",
      inputWithVariant({ type: "service", tracking_mode: "batch" }),
      false,
    ],
    [
      "variant collection cannot have no default",
      inputWithVariant({
        variants: [{ name: "Large", attributes: {}, is_default: false }],
      }),
      false,
    ],
    [
      "variant collection cannot have two defaults",
      inputWithVariant({
        variants: [
          { name: "Large", attributes: {}, is_default: true },
          { name: "Small", attributes: {}, is_default: true },
        ],
      }),
      false,
    ],
  ])("%s", (_label, value, valid) => {
    expect(productInputSchema.safeParse(value).success).toBe(valid);
  });

  it("normalizes IDs and optional response values while requiring valid variant names", () => {
    expect(
      productSchema.parse({
        ...product,
        id: 8,
        unit_id: 4,
        hsn_sac_code_id: 6,
        tax_rate_id: undefined,
        unit: {
          id: 4,
          code: "PCS",
          name: "Pieces",
          is_active: true,
        },
        hsnSacCode: {
          id: 6,
          code: "8471",
          type: "hsn",
        },
        taxRate: {
          id: 9,
          name: "GST",
          type: "gst",
          rate: 18,
          is_active: true,
        },
      }),
    ).toMatchObject({
      id: "8",
      unit_id: "4",
      hsn_sac_code_id: "6",
      tax_rate_id: null,
      unit: { id: "4", code: "PCS" },
      hsnSacCode: { id: "6", code: "8471" },
      taxRate: { id: "9", rate: "18" },
    });
    expect(
      productVariantInputSchema.safeParse({
        name: "",
        attributes: {},
      }).success,
    ).toBe(false);
  });
});

describe("RealProductDataSource", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
  });

  it("sends prefix search and filters with scoped auth headers", async () => {
    const fetchMock = installFetch([jsonResponse(200, paginator([product]))]);
    const source = new RealProductDataSource();
    await expect(
      source.list(
        "company-1",
        {
          q: "ZZ",
          type: "product",
          is_active: true,
          per_page: 25,
          page: 2,
        },
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ data: [product] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "/api/v1/products?q=ZZ&type=product&is_active=true&per_page=25&page=2",
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("accepts product-list rows without SKU when the API omits that field", async () => {
    const listProduct = {
      id: 14,
      type: "service",
      name: "web devv",
      unit_id: 12,
      hsn_sac_code_id: 2,
      tax_rate_id: null,
      is_active: true,
      item_name: "web devv",
    };
    installFetch([
      jsonResponse(200, {
        current_page: 1,
        data: [listProduct],
        last_page: 1,
        per_page: 25,
        total: 1,
      }),
    ]);

    const result = await new RealProductDataSource().list("company-1", {
      per_page: 25,
      page: 1,
    });

    expect(result).toMatchObject({
      data: [{ id: "14", name: "web devv" }],
      current_page: 1,
      total: 1,
    });
    expect(result.data[0]).not.toHaveProperty("sku");
  });

  it("omits empty filters and preserves an explicit false status", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, paginator([], 1, 1)),
      jsonResponse(200, paginator([], 1, 1)),
    ]);
    const source = new RealProductDataSource();
    await source.list("company-1", { per_page: 25, page: 1 });
    await source.list("company-1", {
      is_active: false,
      per_page: 50,
      page: 3,
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/v1/products?per_page=25&page=1",
    );
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      "/api/v1/products?is_active=false&per_page=50&page=3",
    );
  });

  it("accepts Laravel resource pagination metadata for product lists", async () => {
    const resourcePage = {
      data: [product],
      links: { first: "/products?page=1", last: "/products?page=1" },
      meta: {
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
      },
    };
    installFetch([
      jsonResponse(200, resourcePage),
      jsonResponse(200, { data: resourcePage }),
    ]);
    const source = new RealProductDataSource();

    await expect(
      source.list("company-1", { per_page: 25, page: 1 }),
    ).resolves.toMatchObject({
      data: [{ id: "product-1" }],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    await expect(
      source.list("company-1", { per_page: 25, page: 1 }),
    ).resolves.toMatchObject({
      data: [{ id: "product-1" }],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
  });

  it("unwraps bare and wrapped product responses and sends mutation payloads", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, product),
      jsonResponse(201, { data: product }),
      jsonResponse(200, product),
      jsonResponse(200, product),
      new Response(null, { status: 204 }),
    ]);
    const source = new RealProductDataSource();
    await expect(source.get("company-1", "product-1")).resolves.toMatchObject({
      id: "product-1",
    });
    const input = inputWithVariant();
    await source.create("company-1", input);
    await source.update("company-1", "product-1", input);
    await source.restore("company-1", "product-1");
    await source.archive("company-1", "product-1");

    const createCall = fetchMock.mock.calls[1];
    expect(String(createCall[0])).toBe("/api/v1/products");
    expect(createCall[1]?.method).toBe("POST");
    expect(new Headers(createCall[1]?.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(createCall[1]?.body))).toMatchObject({
      type: "product",
      name: "ZZ-TEST Notebook",
      variants: [{ name: "Large", is_default: true }],
    });
    expect(fetchMock.mock.calls[2][1]?.method).toBe("PUT");
    expect(fetchMock.mock.calls[3][1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[3][1]?.body).toBe('{"is_active":true}');
    expect(fetchMock.mock.calls[4][1]?.method).toBe("DELETE");
  });

  it("loads item detail while ignoring eager-loaded relation shapes", async () => {
    installFetch([
      jsonResponse(200, {
        data: {
          id: 1,
          type: "product",
          name: "hi",
          sku: "2",
          description: "hello world",
          unit_id: 11,
          hsn_sac_code_id: 1,
          tax_rate_id: null,
          is_active: true,
          tracking_mode: "batch",
          unit: { id: 11, code: "MTR", name: "Meter", is_active: 1 },
          hsnSacCode: { id: 1, code: "2468", type: "HSN" },
          taxRate: null,
          variants: { data: [defaultVariant] },
        },
      }),
    ]);

    await expect(
      new RealProductDataSource().get("company-1", "1"),
    ).resolves.toMatchObject({
      id: "1",
      unit_id: "11",
      hsn_sac_code_id: "1",
    });
  });

  it("loads variant arrays from bare, wrapped, and paginated responses", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, [defaultVariant]),
      jsonResponse(200, { data: [secondVariant] }),
      jsonResponse(200, { data: paginator([defaultVariant]) }),
      jsonResponse(200, null),
      jsonResponse(200, null),
    ]);
    const source = new RealProductDataSource();
    await expect(
      source.listVariants("company-1", "product-1"),
    ).resolves.toHaveLength(1);
    await expect(
      source.listVariants("company-1", "product-1"),
    ).resolves.toMatchObject([{ id: "variant-2" }]);
    await expect(
      source.listVariants("company-1", "product-1"),
    ).resolves.toMatchObject([{ id: "variant-1" }]);
    await expect(source.get("company-1", "product-1")).rejects.toMatchObject({
      kind: "contract",
      status: 502,
    });
    await expect(
      source.listVariants("company-1", "product-1"),
    ).rejects.toMatchObject({ kind: "contract", status: 502 });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/v1/products/product-1/variants",
    );
  });

  it("normalizes empty-array variant attributes from the API", async () => {
    installFetch([
      jsonResponse(200, paginator([{ ...defaultVariant, attributes: [] }])),
    ]);

    await expect(
      new RealProductDataSource().listVariants("company-1", "product-1"),
    ).resolves.toMatchObject([{ attributes: {} }]);
  });

  it("creates, updates, and archives variants on their nested routes", async () => {
    const fetchMock = installFetch([
      jsonResponse(201, { data: defaultVariant }),
      jsonResponse(200, secondVariant),
      new Response(null, { status: 204 }),
    ]);
    const source = new RealProductDataSource();
    const variantInput = {
      name: "Large",
      attributes: { size: "L" },
      is_default: true,
    };
    await source.createVariant("company-1", "product-1", variantInput);
    await source.updateVariant("company-1", "product-1", "variant-2", {
      ...variantInput,
      is_default: false,
    });
    await source.archiveVariant("company-1", "product-1", "variant-2");
    expect(fetchMock.mock.calls.map((call) => call[1]?.method)).toEqual([
      "POST",
      "PUT",
      "DELETE",
    ]);
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      "/api/v1/products/product-1/variants/variant-2",
    );
    expect(
      new Headers(fetchMock.mock.calls[0][1]?.headers).get("X-Company-ID"),
    ).toBe("company-1");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      name: "Large",
      is_default: true,
    });
  });

  it("handles 404, 409, dotted 422, 429, network, and malformed contracts", async () => {
    installFetch([
      jsonResponse(404, { message: "Missing." }),
      jsonResponse(403, { message: "Forbidden." }),
      jsonResponse(409, { message: "Duplicate SKU." }),
      jsonResponse(422, {
        message: "Invalid.",
        errors: { "variants.0.sku": ["The SKU has already been taken."] },
      }),
      jsonResponse(429, { message: "Slow down." }, { "Retry-After": "17" }),
      new Response("{", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      jsonResponse(200, { data: "invalid" }),
      async () => {
        throw new TypeError("Network unavailable.");
      },
    ]);
    const source = new RealProductDataSource();
    await expect(source.get("company-1", "missing")).rejects.toMatchObject({
      status: 404,
    });
    await expect(source.get("company-1", "forbidden")).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      source.create("company-1", inputWithVariant()),
    ).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      source.update("company-1", "product-1", inputWithVariant()),
    ).rejects.toMatchObject({
      status: 422,
      errors: { "variants.0.sku": ["The SKU has already been taken."] },
    });
    await expect(
      source.list("company-1", { per_page: 25, page: 1 }),
    ).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 17,
    });
    await expect(source.get("company-1", "product-1")).rejects.toMatchObject({
      kind: "parse",
    });
    await expect(
      source.listVariants("company-1", "product-1"),
    ).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    });
    await expect(source.get("company-1", "product-1")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("cancels a request when its company-scoped signal is aborted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const controller = new AbortController();
    const pending = new RealProductDataSource().list(
      "company-1",
      { per_page: 25, page: 1 },
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: "aborted" });
  });

  it("selects mock mode only for development and loads the matching source", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    expect(isProductMockMode()).toBe(true);
    expect(await getProductDataSource()).toBeInstanceOf(MockProductDataSource);
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    expect(isProductMockMode()).toBe(false);
    expect(await getProductDataSource()).toBeInstanceOf(RealProductDataSource);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    vi.stubEnv("PROD", true);
    expect(isProductMockMode()).toBe(false);
    expect(await getProductDataSource()).toBeInstanceOf(RealProductDataSource);
    vi.stubEnv("PROD", false);
    vi.stubEnv("DEV", false);
    expect(isProductMockMode()).toBe(true);
    expect(await getProductDataSource()).toBeInstanceOf(RealProductDataSource);
  });
});

describe("MockProductDataSource", () => {
  beforeEach(() => {
    resetProductMockData();
  });

  it("filters by name or SKU prefix, type, status, and clamps pages", async () => {
    const source = new MockProductDataSource();
    expect(
      (
        await source.list("company-1", {
          q: "sample-consult",
          per_page: 25,
          page: 1,
        })
      ).data[0]?.type,
    ).toBe("service");
    expect(
      (
        await source.list("company-1", {
          type: "product",
          is_active: true,
          per_page: 1,
          page: 90,
        })
      ).current_page,
    ).toBe(2);
    expect(
      (
        await source.list("company-1", {
          q: "not found",
          per_page: 25,
          page: 1,
        })
      ).total,
    ).toBe(0);
  });

  it("creates, updates, archives, restores, and validates variant invariants", async () => {
    const source = new MockProductDataSource();
    const withoutVariants = inputWithVariant();
    delete withoutVariants.variants;
    const noVariantProduct = await source.create("company-1", withoutVariants);
    expect(noVariantProduct.variants_count).toBe(0);
    expect(await source.listVariants("company-1", noVariantProduct.id)).toEqual(
      [],
    );
    const created = await source.create("company-1", inputWithVariant());
    expect(created.variants).toHaveLength(1);
    expect(
      (await source.get("company-1", created.id)).variants?.[0]?.is_default,
    ).toBe(true);
    const variant = await source.createVariant("company-1", created.id, {
      name: "Small",
      attributes: { size: "S" },
    });
    expect(variant.is_default).toBe(false);
    await expect(
      source.archiveVariant(
        "company-1",
        created.id,
        created.variants?.[0]?.id ?? "",
      ),
    ).rejects.toThrow("default variant cannot be archived");
    await expect(
      source.archiveVariant("company-1", created.id, "missing-variant"),
    ).rejects.toThrow("404");
    await source.archiveVariant("company-1", created.id, variant.id);
    await source.updateVariant("company-1", created.id, variant.id, {
      ...variant,
      is_default: true,
      is_active: true,
    });
    await source.archive("company-1", created.id);
    expect((await source.get("company-1", created.id)).is_active).toBe(false);
    expect(
      (
        await source.list("company-1", {
          is_active: false,
          per_page: 25,
          page: 1,
        })
      ).data,
    ).toContainEqual(expect.objectContaining({ id: created.id }));
    await source.restore("company-1", created.id);
    await source.update("company-1", created.id, {
      ...inputWithVariant(),
      name: "Updated item",
    });
    expect((await source.get("company-1", created.id)).name).toBe(
      "Updated item",
    );
    await expect(source.get("company-1", "missing")).rejects.toThrow("404");
    await expect(source.listVariants("company-1", "missing")).rejects.toThrow(
      "404",
    );
    await expect(
      source.updateVariant("company-1", created.id, "missing", {
        name: "Missing",
        attributes: {},
      }),
    ).rejects.toThrow("404");
  });

  it("handles empty variant sets, inactive products, and default promotion", async () => {
    const source = new MockProductDataSource();
    const created = await source.create(
      "company-1",
      inputWithVariant({ is_active: false, variants: [] }),
    );
    expect(created.is_active).toBe(false);
    expect(created.variants).toEqual([]);
    await expect(
      source.createVariant("company-1", created.id, {
        name: "Non-default",
        attributes: {},
      }),
    ).rejects.toThrow("Exactly one default variant is required.");
    const variant = await source.createVariant("company-1", created.id, {
      name: "Default",
      is_default: true,
      attributes: { size: "S" },
    });
    expect(variant).toMatchObject({
      sku: null,
      barcode: null,
      is_default: true,
      is_active: true,
    });
    await expect(
      source.updateVariant("company-1", created.id, variant.id, {
        ...variant,
        is_default: false,
      }),
    ).rejects.toThrow("Choose another default variant");
    const copy = await source.listVariants("company-1", created.id);
    if (copy[0]) copy[0].attributes.size = "mutated";
    expect(
      (await source.listVariants("company-1", created.id))[0]?.attributes.size,
    ).toBe("S");
    const updated = await source.update("company-1", created.id, {
      ...inputWithVariant({ variants: [] }),
      name: "Still inactive",
    });
    expect(updated.is_active).toBe(false);
  });
});

describe("Product screens", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetProductMockData();
    resetReferenceMockData();
  });

  it("lists items with resolved reference labels and prefix search", async () => {
    const user = userEvent.setup();
    renderList();
    expect(await screen.findByText("Sample ledger notebook")).toBeVisible();
    const notebookRow = screen.getByRole("row", {
      name: /Sample ledger notebook/,
    });
    expect(within(notebookRow).getByText("Pieces")).toBeVisible();
    expect(within(notebookRow).getByText("8471")).toBeVisible();
    expect(within(notebookRow).getByText("GST 18%")).toBeVisible();
    await user.type(screen.getByLabelText("Search by item name or SKU"), "S");
    expect(
      screen.getByText("Enter at least 2 characters to search."),
    ).toBeVisible();
    await user.type(
      screen.getByLabelText("Search by item name or SKU"),
      "AMPLE-CONSULT",
    );
    expect(await screen.findByText("Sample consulting service")).toBeVisible();
    await waitFor(() => {
      expect(
        screen.queryByText("Sample ledger notebook"),
      ).not.toBeInTheDocument();
    });
  });

  it("applies item type and status filters and renders an empty state", async () => {
    const user = userEvent.setup();
    renderList();
    expect(await screen.findByText("Sample ledger notebook")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Type"), "service");
    expect(await screen.findByText("Sample consulting service")).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByText("Sample ledger notebook"),
      ).not.toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText("Status"), "archived");
    expect(await screen.findByText("No items found")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    expect(await screen.findByText("Sample consulting service")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Type"), "all");
    expect(await screen.findByText("Sample ledger notebook")).toBeVisible();
  });

  it("resolves missing reference IDs as explicit unknown labels", async () => {
    vi.spyOn(MockProductDataSource.prototype, "list").mockResolvedValue(
      paginator([
        {
          ...product,
          unit_id: "missing-unit",
          hsn_sac_code_id: "missing-code",
          tax_rate_id: "missing-rate",
        },
      ]),
    );
    renderList(["product.view"]);
    expect(await screen.findByText("Unknown (ID missing-unit)")).toBeVisible();
    expect(screen.getByText("Unknown (ID missing-code)")).toBeVisible();
    expect(screen.getByText("Unknown (ID missing-rate)")).toBeVisible();
    expect(screen.getByText("Read-only")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "New item" }),
    ).not.toBeInTheDocument();
  });

  it("shows a forbidden response and allows an explicit retry", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    let firstUnitsRequest = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/masters/units") && firstUnitsRequest) {
          firstUnitsRequest = false;
          return jsonResponse(403, { message: "Forbidden." });
        }
        if (url.includes("/masters/units")) {
          return jsonResponse(
            200,
            paginator([
              { id: "unit-1", code: "PCS", name: "Pieces", is_active: true },
            ]),
          );
        }
        if (url.includes("/masters/hsn-sac-codes")) {
          return jsonResponse(200, paginator([]));
        }
        if (url.includes("/masters/tax-rates")) {
          return jsonResponse(200, paginator([]));
        }
        return jsonResponse(200, paginator([product]));
      }),
    );
    renderList();
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden.");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("ZZ-TEST Notebook")).toBeVisible();
  });

  it("paginates item results and returns to the previous page", async () => {
    vi.spyOn(MockProductDataSource.prototype, "list").mockImplementation(
      async (_companyId, params) =>
        params.page === 1
          ? {
              ...paginator([{ ...product, name: "Page One" }]),
              last_page: 2,
              total: 2,
            }
          : {
              ...paginator([{ ...product, id: "page-two", name: "Page Two" }]),
              current_page: 2,
              last_page: 2,
              total: 2,
            },
    );
    const user = userEvent.setup();
    renderList();
    expect(await screen.findByText("Page One")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page Two")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Page One")).toBeVisible();
  });

  it("creates a service with a SAC and inline variants, then manages its detail", async () => {
    const user = userEvent.setup();
    renderItemRoutes("/masters/items/new");
    expect(
      await screen.findByRole("heading", { name: "New item" }),
    ).toBeVisible();
    await screen.findByLabelText("Type");
    await user.selectOptions(screen.getByLabelText("Type"), "service");
    await user.type(screen.getByLabelText("Name"), "ZZ-TEST Consulting");
    await user.type(screen.getByLabelText("SKU"), "ZZ-TEST-CONSULT");
    await user.selectOptions(screen.getByLabelText("Unit"), "mock-unit-2");
    await user.selectOptions(
      screen.getByLabelText("HSN/SAC code"),
      "mock-code-2",
    );
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    const firstVariant = screen.getByRole("group", { name: "Variant 1" });
    await user.type(within(firstVariant).getByLabelText("Name"), "Standard");
    await user.type(
      within(firstVariant).getByLabelText("Attributes"),
      "level=standard",
    );
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    const secondVariant = screen.getByRole("group", { name: "Variant 2" });
    await user.type(within(secondVariant).getByLabelText("Name"), "Premium");
    await user.type(
      within(secondVariant).getByLabelText("SKU"),
      "ZZ-TEST-PREMIUM",
    );
    await user.click(screen.getByRole("button", { name: "Save item" }));
    expect(
      await screen.findByRole("heading", { name: "ZZ-TEST Consulting" }),
    ).toBeVisible();
    expect(screen.getByText("998314 (SAC)")).toBeVisible();
    expect(screen.getByText("Standard")).toBeVisible();
    expect(screen.getByText("Premium")).toBeVisible();
    const defaultRow = screen.getByRole("row", { name: /Standard/ });
    expect(
      within(defaultRow).getByRole("button", { name: "Archive" }),
    ).toBeDisabled();
    const otherRow = screen.getByRole("row", { name: /Premium/ });
    await user.click(within(otherRow).getByRole("button", { name: "Archive" }));
    expect(await screen.findByText("Archived")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /Premium/ })).getByRole("button", {
        name: "Restore",
      }),
    );
    await waitFor(() => {
      expect(
        within(screen.getByRole("row", { name: /Premium/ })).getByText(
          "Active",
        ),
      ).toBeVisible();
    });
    await user.click(screen.getByRole("button", { name: "Archive item" }));
    const archiveDialog = screen.getByRole("dialog");
    expect(archiveDialog).toBeVisible();
    await user.click(
      within(archiveDialog).getByRole("button", { name: "Archive item" }),
    );
    expect(
      await screen.findByText("Archived", { selector: "dd" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Restore item" }));
    const restoreDialog = screen.getByRole("dialog");
    await user.click(
      within(restoreDialog).getByRole("button", { name: "Restore item" }),
    );
    expect(await screen.findByText("Active", { selector: "dd" })).toBeVisible();
  }, 15000);

  it("shows a guided setup when required reference data is missing", async () => {
    const emptyPage = {
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 0,
    };
    vi.spyOn(
      (await import("../features/masters/referenceMockDataSource"))
        .MockReferenceDataSource.prototype,
      "listUnits",
    ).mockResolvedValue(emptyPage);
    renderItemRoutes("/masters/items/new");
    expect(await screen.findByText("Reference data is required")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Set up reference data" }),
    ).toHaveAttribute("href", "/masters/reference-data");
  });

  it("keeps the item form unavailable without manage permission", async () => {
    renderItemRoutes("/masters/items/new", ["product.view"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "read-only without product.manage",
    );
  });

  it("edits item fields while preserving tracking mode and keeps detail read-only without manage", async () => {
    const user = userEvent.setup();
    const rendered = renderItemRoutes("/masters/items/fake-item-1/edit");
    expect(
      await screen.findByRole("heading", { name: "Edit item" }),
    ).toBeVisible();
    await screen.findByLabelText(/^Tracking mode/);
    expect(screen.getByLabelText(/^Tracking mode/)).toBeDisabled();
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Updated sample notebook");
    await user.click(screen.getByRole("button", { name: "Save item" }));
    expect(
      await screen.findByRole("heading", { name: "Updated sample notebook" }),
    ).toBeVisible();
    expect(screen.getByText("A5")).toBeVisible();
    expect(screen.getByText("A4")).toBeVisible();

    rendered.unmount();
    renderItemRoutes("/masters/items/fake-item-1", ["product.view"]);
    expect(
      await screen.findByRole("heading", { name: "Updated sample notebook" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Edit item" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add variant" }),
    ).not.toBeInTheDocument();
  });

  it("omits tracking mode on update when the API did not return it", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    const productWithoutTracking = {
      ...product,
      tracking_mode: undefined,
    };
    let updateBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/masters/units?")) {
          return jsonResponse(
            200,
            paginator([
              {
                id: "mock-unit-1",
                code: "PCS",
                name: "Pieces",
                is_active: true,
              },
            ]),
          );
        }
        if (url.includes("/masters/hsn-sac-codes?")) {
          return jsonResponse(
            200,
            paginator([
              {
                id: "mock-code-1",
                code: "8471",
                type: "hsn",
                is_active: true,
              },
            ]),
          );
        }
        if (url.includes("/masters/tax-rates?")) {
          return jsonResponse(200, paginator([]));
        }
        if (url === "/api/v1/products/product-1/variants") {
          return jsonResponse(200, [defaultVariant, secondVariant]);
        }
        if (url === "/api/v1/products/product-1" && init?.method === "PUT") {
          updateBody = JSON.parse(String(init.body));
          return jsonResponse(200, productWithoutTracking);
        }
        if (url === "/api/v1/products/product-1") {
          return jsonResponse(200, productWithoutTracking);
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );
    renderItemRoutes("/masters/items/product-1/edit");
    await screen.findByLabelText(/^Tracking mode/);
    await userEvent.click(screen.getByRole("button", { name: "Save item" }));
    await waitFor(() => expect(updateBody).toBeDefined());
    expect(updateBody).not.toHaveProperty("tracking_mode");
  });

  it("edits variants, protects the active default, and restores archived variants", async () => {
    const user = userEvent.setup();
    renderItemRoutes("/masters/items/fake-item-1");
    await screen.findByRole("heading", { name: "Sample ledger notebook" });
    const a4Row = screen.getByRole("row", { name: /A4/ });
    await user.click(within(a4Row).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Attributes"));
    await user.type(screen.getByLabelText("Attributes"), "size=A4,size=S");
    await user.click(screen.getByRole("button", { name: "Save variant" }));
    expect(
      await screen.findByText(
        "Attributes must be unique key=value pairs separated by commas.",
      ),
    ).toBeVisible();
    await user.clear(screen.getByLabelText("Attributes"));
    await user.type(screen.getByLabelText("Attributes"), "size=A4, color=blue");
    await user.click(screen.getByRole("button", { name: "Save variant" }));
    expect(await screen.findByText("size=A4, color=blue")).toBeVisible();

    await user.type(screen.getByLabelText("Name"), "A3");
    await user.type(screen.getByLabelText("Attributes"), "size=A3");
    await user.click(screen.getByLabelText("Default"));
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    expect(await screen.findByRole("row", { name: /A3/ })).toBeVisible();

    const a5Row = screen.getByRole("row", { name: /A5/ });
    await user.click(within(a5Row).getByRole("button", { name: "Archive" }));
    expect(await screen.findByText("Archived")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /A5/ })).getByRole("button", {
        name: "Restore",
      }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /A5/ })).getByText("Active"),
      ).toBeVisible(),
    );
  });

  it("shows a clear empty state when an item has no variants", async () => {
    const source = new MockProductDataSource();
    const getProduct = MockProductDataSource.prototype.get;
    vi.spyOn(MockProductDataSource.prototype, "get").mockImplementation(
      async (companyId, id) => {
        const result = await getProduct.call(source, companyId, id);
        delete result.variants;
        return result;
      },
    );
    const listVariants = vi.spyOn(
      MockProductDataSource.prototype,
      "listVariants",
    );
    renderItemRoutes("/masters/items/fake-item-2");
    expect(await screen.findByText("No variants configured.")).toBeVisible();
    expect(listVariants).toHaveBeenCalledOnce();
  });

  it("requires one default variant and parses attributes before creating", async () => {
    const user = userEvent.setup();
    renderItemRoutes("/masters/items/new");
    await screen.findByRole("heading", { name: "New item" });
    await screen.findByLabelText("Name");
    await user.type(screen.getByLabelText("Name"), "ZZ-TEST validation");
    await user.type(screen.getByLabelText("SKU"), "ZZ-TEST-VALIDATION");
    await user.selectOptions(screen.getByLabelText("Unit"), "mock-unit-1");
    await user.selectOptions(
      screen.getByLabelText("HSN/SAC code"),
      "mock-code-1",
    );
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    const first = screen.getByRole("group", { name: "Variant 1" });
    await user.type(within(first).getByLabelText("Name"), "First");
    await user.type(within(first).getByLabelText("Attributes"), "size=L");
    const second = screen.getByRole("group", { name: "Variant 2" });
    await user.type(within(second).getByLabelText("Name"), "Second");
    await user.click(
      within(first).getByRole("button", { name: "Remove variant" }),
    );
    await user.clear(
      within(screen.getByRole("group", { name: "Variant 1" })).getByLabelText(
        "Attributes",
      ),
    );
    await user.type(
      within(screen.getByRole("group", { name: "Variant 1" })).getByLabelText(
        "Attributes",
      ),
      "invalid",
    );
    await user.click(screen.getByRole("button", { name: "Save item" }));
    expect(
      await screen.findByText(
        "Attributes must be unique key=value pairs separated by commas.",
      ),
    ).toBeVisible();
    await user.clear(
      within(screen.getByRole("group", { name: "Variant 1" })).getByLabelText(
        "Attributes",
      ),
    );
    await user.type(
      within(screen.getByRole("group", { name: "Variant 1" })).getByLabelText(
        "Attributes",
      ),
      "size=small",
    );
    await user.click(screen.getByRole("button", { name: "Save item" }));
    expect(
      await screen.findByText("Choose exactly one default variant."),
    ).toBeVisible();
  });

  it("shows server-side duplicate SKU errors on the form", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    const references = {
      units: paginator(
        [{ id: "unit", code: "PCS", name: "Pieces", is_active: true }],
        1,
        1,
      ),
      codes: paginator(
        [{ id: "hsn", code: "1234", type: "hsn", is_active: true }],
        1,
        1,
      ),
      rates: paginator([], 1, 1),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/masters/units"))
          return jsonResponse(200, references.units);
        if (url.includes("/masters/hsn-sac-codes"))
          return jsonResponse(200, references.codes);
        if (url.includes("/masters/tax-rates"))
          return jsonResponse(200, references.rates);
        if (url === "/api/v1/products" && init?.method === "POST") {
          return jsonResponse(422, {
            message: "Validation failed.",
            errors: {
              sku: ["The SKU has already been taken."],
              "variants.0.sku": ["The variant SKU has already been taken."],
            },
          });
        }
        throw new Error("Unexpected request.");
      }),
    );
    const user = userEvent.setup();
    renderItemRoutes("/masters/items/new");
    await screen.findByRole("heading", { name: "New item" });
    await screen.findByLabelText("Name");
    await user.type(screen.getByLabelText(/^Name/), "ZZ-TEST duplicate");
    await user.type(screen.getByLabelText("SKU"), "DUPLICATE-SKU");
    await user.selectOptions(screen.getByLabelText("Unit"), "unit");
    await user.selectOptions(screen.getByLabelText("HSN/SAC code"), "hsn");
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    const variant = screen.getByRole("group", { name: "Variant 1" });
    await user.type(within(variant).getByLabelText("Name"), "Duplicate");
    await user.type(within(variant).getByLabelText("SKU"), "DUPLICATE-VARIANT");
    await user.click(screen.getByRole("button", { name: "Save item" }));
    expect(
      await screen.findByText("The SKU has already been taken."),
    ).toBeVisible();
    expect(
      await screen.findByText("The variant SKU has already been taken."),
    ).toBeVisible();
  });

  it("shows item not found for a missing ID", async () => {
    renderItemRoutes("/masters/items/missing");
    expect(
      await screen.findByRole("heading", { name: "Item could not be loaded" }),
    ).toBeVisible();
  });
});
