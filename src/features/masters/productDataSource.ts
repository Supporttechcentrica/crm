import type { ZodType } from "zod";
import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import {
  productInputSchema,
  productListSchema,
  productPaginatorSchema,
  productDetailSchema,
  productSchema,
  productVariantInputSchema,
  productVariantSchema,
} from "../../shared/api/masterSchemas.mjs";

export type Product = z.infer<typeof productSchema>;
export type ProductListItem = z.infer<typeof productListSchema>;
export type ProductVariant = z.infer<typeof productVariantSchema>;
export type ProductInput = z.input<typeof productInputSchema>;
export type ProductVariantInput = z.input<typeof productVariantInputSchema>;
export type ProductListParams = {
  q?: string;
  type?: "product" | "service";
  is_active?: boolean;
  per_page: number;
  page: number;
};
export type ProductListResult = z.infer<typeof productPaginatorSchema>;

export interface ProductDataSource {
  list(
    companyId: string,
    params: ProductListParams,
    signal?: AbortSignal,
  ): Promise<ProductListResult>;
  get(companyId: string, id: string, signal?: AbortSignal): Promise<Product>;
  listVariants(
    companyId: string,
    productId: string,
    signal?: AbortSignal,
  ): Promise<ProductVariant[]>;
  create(companyId: string, input: ProductInput): Promise<Product>;
  update(companyId: string, id: string, input: ProductInput): Promise<Product>;
  archive(companyId: string, id: string): Promise<void>;
  restore(companyId: string, id: string): Promise<Product>;
  createVariant(
    companyId: string,
    productId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant>;
  updateVariant(
    companyId: string,
    productId: string,
    variantId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant>;
  archiveVariant(
    companyId: string,
    productId: string,
    variantId: string,
  ): Promise<void>;
}

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned a malformed product response.",
  });
}

function parseWrapped<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (value && typeof value === "object" && "data" in value) {
    const wrapped = schema.safeParse(value.data);
    if (wrapped.success) return wrapped.data;
  }
  throw contractError();
}

const productResourcePaginatorSchema = z
  .object({
    data: z.array(productListSchema),
    meta: z
      .object({
        current_page: z.number().int().min(1),
        last_page: z.number().int().min(1),
        per_page: z.number().int().min(1).max(100),
        total: z.number().int().min(0),
      })
      .passthrough(),
  })
  .passthrough()
  .transform(({ data, meta }) => ({ data, ...meta }));

function parseProductPaginator(value: unknown): ProductListResult {
  const candidates = [value];
  if (value && typeof value === "object" && "data" in value) {
    candidates.push(value.data);
  }
  for (const candidate of candidates) {
    const paginator = productPaginatorSchema.safeParse(candidate);
    if (paginator.success) return paginator.data;
    const resourcePaginator =
      productResourcePaginatorSchema.safeParse(candidate);
    if (resourcePaginator.success) return resourcePaginator.data;
  }
  throw contractError();
}

function parseVariants(value: unknown): ProductVariant[] {
  const direct = z.array(productVariantSchema).safeParse(value);
  if (direct.success) return direct.data;
  if (value && typeof value === "object" && "data" in value) {
    const data = value.data;
    const wrapped = z.array(productVariantSchema).safeParse(data);
    if (wrapped.success) return wrapped.data;
    if (data && typeof data === "object" && "data" in data) {
      const nested = z.array(productVariantSchema).safeParse(data.data);
      if (nested.success) return nested.data;
    }
  }
  throw contractError();
}

export class RealProductDataSource implements ProductDataSource {
  async list(
    companyId: string,
    params: ProductListParams,
    signal?: AbortSignal,
  ): Promise<ProductListResult> {
    const query = new URLSearchParams();
    if (params.q) query.set("q", params.q);
    if (params.type) query.set("type", params.type);
    if (params.is_active !== undefined) {
      query.set("is_active", params.is_active ? "true" : "false");
    }
    query.set("per_page", String(params.per_page));
    query.set("page", String(params.page));
    const response = await apiRequest<unknown>(`/api/v1/products?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
    return parseProductPaginator(response);
  }

  async get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<Product> {
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(id)}`,
      { scope: "company", companyId, signal },
    );
    return parseWrapped(productDetailSchema, response);
  }

  async listVariants(
    companyId: string,
    productId: string,
    signal?: AbortSignal,
  ): Promise<ProductVariant[]> {
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(productId)}/variants`,
      { scope: "company", companyId, signal },
    );
    return parseVariants(response);
  }

  async create(companyId: string, input: ProductInput): Promise<Product> {
    const body = productInputSchema.parse(input);
    const response = await apiRequest<unknown>("/api/v1/products", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return parseWrapped(productSchema, response);
  }

  async update(
    companyId: string,
    id: string,
    input: ProductInput,
  ): Promise<Product> {
    const body = productInputSchema.parse(input);
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return parseWrapped(productSchema, response);
  }

  async archive(companyId: string, id: string): Promise<void> {
    await apiRequest<void>(`/api/v1/products/${encodeURIComponent(id)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
    });
  }

  async restore(companyId: string, id: string): Promise<Product> {
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: true }),
      },
    );
    return parseWrapped(productSchema, response);
  }

  async createVariant(
    companyId: string,
    productId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant> {
    const body = productVariantInputSchema.parse(input);
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(productId)}/variants`,
      {
        scope: "company",
        companyId,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return parseWrapped(productVariantSchema, response);
  }

  async updateVariant(
    companyId: string,
    productId: string,
    variantId: string,
    input: ProductVariantInput,
  ): Promise<ProductVariant> {
    const body = productVariantInputSchema.parse(input);
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
      {
        scope: "company",
        companyId,
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return parseWrapped(productVariantSchema, response);
  }

  async archiveVariant(
    companyId: string,
    productId: string,
    variantId: string,
  ): Promise<void> {
    await apiRequest<void>(
      `/api/v1/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
      { scope: "company", companyId, method: "DELETE" },
    );
  }
}

export function isProductMockMode(): boolean {
  return !import.meta.env.PROD && import.meta.env.VITE_USE_MOCK_API === "true";
}

export async function getProductDataSource(): Promise<ProductDataSource> {
  if (!import.meta.env.DEV || !isProductMockMode()) {
    return new RealProductDataSource();
  }
  const parts = ["./product", "Mock", "DataSource"];
  const module = await import(/* @vite-ignore */ parts.join(""));
  return new module.MockProductDataSource();
}
