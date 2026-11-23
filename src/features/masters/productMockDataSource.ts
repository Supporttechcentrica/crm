import {
  productInputSchema,
  productVariantInputSchema,
} from "../../shared/api/masterSchemas.mjs";
import type {
  Product,
  ProductDataSource,
  ProductInput,
  ProductListParams,
  ProductListResult,
  ProductVariant,
  ProductVariantInput,
} from "./productDataSource";

const initialProducts: Product[] = [
  {
    id: "fake-item-1",
    type: "product",
    name: "Sample ledger notebook",
    sku: "SAMPLE-NOTEBOOK",
    unit_id: "mock-unit-1",
    hsn_sac_code_id: "mock-code-1",
    tax_rate_id: "mock-rate-1",
    is_active: true,
    tracking_mode: "none",
    description: "Non-stock sample item.",
    variants_count: 2,
  },
  {
    id: "fake-item-2",
    type: "service",
    name: "Sample consulting service",
    sku: "SAMPLE-CONSULT",
    unit_id: "mock-unit-2",
    hsn_sac_code_id: "mock-code-2",
    tax_rate_id: null,
    is_active: true,
    tracking_mode: "none",
    variants_count: 0,
  },
  {
    id: "fake-item-3",
    type: "product",
    name: "Sample tracked item",
    sku: "SAMPLE-BATCH",
    unit_id: "mock-unit-1",
    hsn_sac_code_id: "mock-code-1",
    tax_rate_id: "mock-rate-1",
    is_active: true,
    tracking_mode: "batch",
    variants_count: 1,
  },
];

const initialVariants: Record<string, ProductVariant[]> = {
  "fake-item-1": [
    {
      id: "fake-variant-1",
      name: "A5",
      sku: "SAMPLE-NOTEBOOK-A5",
      barcode: null,
      attributes: { size: "A5" },
      is_default: true,
      is_active: true,
    },
    {
      id: "fake-variant-2",
      name: "A4",
      sku: "SAMPLE-NOTEBOOK-A4",
      barcode: null,
      attributes: { size: "A4" },
      is_default: false,
      is_active: true,
    },
  ],
};

let products = initialProducts.map((item) => ({ ...item }));
let variants = Object.fromEntries(
  Object.entries(initialVariants).map(([id, entries]) => [
    id,
    entries.map((entry) => ({ ...entry, attributes: { ...entry.attributes } })),
  ]),
);
let nextProductId = 3;
let nextVariantId = 3;

export function resetProductMockData(): void {
  products = initialProducts.map((item) => ({ ...item }));
  variants = Object.fromEntries(
    Object.entries(initialVariants).map(([id, entries]) => [
      id,
      entries.map((entry) => ({
        ...entry,
        attributes: { ...entry.attributes },
      })),
    ]),
  );
  nextProductId = 3;
  nextVariantId = 3;
}

function missingRecord(): Error {
  return new Error("404");
}

function findProduct(id: string): Product {
  const found = products.find((item) => item.id === id);
  if (!found) throw missingRecord();
  return found;
}

function listResult(
  rows: Product[],
  params: ProductListParams,
): ProductListResult {
  const lastPage = Math.max(1, Math.ceil(rows.length / params.per_page));
  const currentPage = Math.min(params.page, lastPage);
  const start = (currentPage - 1) * params.per_page;
  return {
    data: rows.slice(start, start + params.per_page),
    current_page: currentPage,
    last_page: lastPage,
    per_page: params.per_page,
    total: rows.length,
  };
}

function copyProduct(product: Product): Product {
  return {
    ...product,
    ...(product.variants
      ? {
          variants: product.variants.map((variant) => ({
            ...variant,
            attributes: { ...variant.attributes },
          })),
        }
      : {}),
  };
}

function copyVariant(variant: ProductVariant): ProductVariant {
  return { ...variant, attributes: { ...variant.attributes } };
}

function normalizeVariant(input: ProductVariantInput): ProductVariant {
  const parsed = productVariantInputSchema.parse(input);
  return {
    ...parsed,
    id: `fake-variant-${nextVariantId++}`,
    sku: parsed.sku ?? null,
    barcode: parsed.barcode ?? null,
  };
}

export class MockProductDataSource implements ProductDataSource {
  async list(
    _companyId: string,
    params: ProductListParams,
  ): Promise<ProductListResult> {
    let rows = [...products];
    if (params.q) {
      const query = params.q.toLocaleLowerCase();
      rows = rows.filter(
        (product) =>
          product.name.toLocaleLowerCase().startsWith(query) ||
          product.sku.toLocaleLowerCase().startsWith(query),
      );
    }
    if (params.type)
      rows = rows.filter((product) => product.type === params.type);
    if (params.is_active !== undefined) {
      rows = rows.filter((product) => product.is_active === params.is_active);
    }
    return listResult(rows, params);
  }

  async get(_companyId: string, id: string): Promise<Product> {
    const product = findProduct(id);
    return {
      ...copyProduct(product),
      variants: (variants[id] ?? []).map(copyVariant),
    };
  }

  async listVariants(
    _companyId: string,
    productId: string,
  ): Promise<ProductVariant[]> {
    findProduct(productId);
    return (variants[productId] ?? []).map(copyVariant);
  }

  async create(_companyId: string, input: ProductInput): Promise<Product> {
    const parsed = productInputSchema.parse(input);
    const product: Product = {
      id: `fake-item-${nextProductId++}`,
      type: parsed.type,
      name: parsed.name,
      sku: parsed.sku,
      unit_id: parsed.unit_id,
      hsn_sac_code_id: parsed.hsn_sac_code_id,
      tax_rate_id: parsed.tax_rate_id,
      is_active: parsed.is_active ?? true,
      tracking_mode: parsed.tracking_mode,
      description: parsed.description ?? null,
      variants_count: parsed.variants?.length ?? 0,
    };
    products = [product, ...products];
    variants[product.id] = (parsed.variants ?? []).map(normalizeVariant);
    return copyProduct({ ...product, variants: variants[product.id] });
  }

  async update(
    _companyId: string,
    id: string,
    input: ProductInput,
  ): Promise<Product> {
    const current = findProduct(id);
    const parsed = productInputSchema.parse(input);
    const updated: Product = {
      ...current,
      type: parsed.type,
      name: parsed.name,
      sku: parsed.sku,
      unit_id: parsed.unit_id,
      hsn_sac_code_id: parsed.hsn_sac_code_id,
      tax_rate_id: parsed.tax_rate_id,
      is_active: parsed.is_active ?? current.is_active,
      tracking_mode: parsed.tracking_mode,
      description: parsed.description ?? null,
    };
    products = products.map((product) =>
      product.id === id ? updated : product,
    );
    return copyProduct(updated);
  }

  async archive(_companyId: string, id: string): Promise<void> {
    const product = findProduct(id);
    product.is_active = false;
  }

  async restore(_companyId: string, id: string): Promise<Product> {
    const product = findProduct(id);
    product.is_active = true;
    return copyProduct(product);
  }

  async createVariant(
    _companyId: string,
    productId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant> {
    findProduct(productId);
    const created = normalizeVariant(input);
    const current = variants[productId] ?? [];
    if (created.is_default) {
      variants[productId] = current.map((variant) => ({
        ...variant,
        is_default: false,
      }));
    } else if (current.length === 0) {
      throw new Error("Exactly one default variant is required.");
    }
    variants[productId] = [...(variants[productId] ?? current), created];
    return copyVariant(created);
  }

  async updateVariant(
    _companyId: string,
    productId: string,
    variantId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant> {
    findProduct(productId);
    const current = variants[productId] ?? [];
    const index = current.findIndex((variant) => variant.id === variantId);
    if (index < 0) throw missingRecord();
    const parsed = productVariantInputSchema.parse(input);
    if (parsed.is_default) {
      for (const variant of current) variant.is_default = false;
    } else if (current[index].is_default) {
      throw new Error(
        "Choose another default variant before changing this one.",
      );
    }
    const updated = { ...current[index], ...parsed };
    current[index] = updated;
    return copyVariant(updated);
  }

  async archiveVariant(
    _companyId: string,
    productId: string,
    variantId: string,
  ): Promise<void> {
    findProduct(productId);
    const variant = (variants[productId] ?? []).find(
      (item) => item.id === variantId,
    );
    if (!variant) throw missingRecord();
    if (variant.is_default) {
      throw new Error("The default variant cannot be archived.");
    }
    variant.is_active = false;
  }
}
