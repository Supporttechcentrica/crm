import type { ZodType } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import { CompanyScopedCache } from "../../shared/api/companyCache";
import {
  hsnSacCodeSchema,
  hsnSacInputSchema,
  hsnSacPaginatorSchema,
  taxRateSchema,
  taxRateInputSchema,
  taxRatePaginatorSchema,
  referenceUnitSchema,
  unitInputSchema,
  unitPaginatorSchema,
} from "../../shared/api/masterSchemas.mjs";
import type { z } from "zod";

export type ReferenceUnit = z.infer<typeof unitPaginatorSchema>["data"][number];
export type HsnSacCode = z.infer<typeof hsnSacPaginatorSchema>["data"][number];
export type TaxRate = z.infer<typeof taxRatePaginatorSchema>["data"][number];
export type ReferencePage<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};
export type ReferencePageParams = { page: number; per_page: number };
export type UnitInput = z.input<typeof unitInputSchema>;
export type HsnSacInput = z.input<typeof hsnSacInputSchema>;
export type TaxRateInput = z.input<typeof taxRateInputSchema>;

type Resource = "units" | "hsn-sac-codes" | "tax-rates";
type CacheEntry = { etag: string; data: unknown };

export interface ReferenceDataSource {
  listUnits(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ): Promise<ReferencePage<ReferenceUnit>>;
  listHsnSacCodes(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ): Promise<ReferencePage<HsnSacCode>>;
  listTaxRates(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ): Promise<ReferencePage<TaxRate>>;
  createUnit(companyId: string, input: UnitInput): Promise<ReferenceUnit>;
  updateUnit(
    companyId: string,
    id: string,
    input: UnitInput,
  ): Promise<ReferenceUnit>;
  archiveUnit(companyId: string, id: string): Promise<void>;
  restoreUnit(companyId: string, id: string): Promise<ReferenceUnit>;
  createHsnSacCode(companyId: string, input: HsnSacInput): Promise<HsnSacCode>;
  updateHsnSacCode(
    companyId: string,
    id: string,
    input: HsnSacInput,
  ): Promise<HsnSacCode>;
  archiveHsnSacCode(companyId: string, id: string): Promise<void>;
  restoreHsnSacCode(companyId: string, id: string): Promise<HsnSacCode>;
  createTaxRate(companyId: string, input: TaxRateInput): Promise<TaxRate>;
  updateTaxRate(
    companyId: string,
    id: string,
    input: TaxRateInput,
  ): Promise<TaxRate>;
  archiveTaxRate(companyId: string, id: string): Promise<void>;
  restoreTaxRate(companyId: string, id: string): Promise<TaxRate>;
}

const etagCache = new CompanyScopedCache();
const resourceSchemas = {
  units: { list: unitPaginatorSchema, item: referenceUnitSchema },
  "hsn-sac-codes": { list: hsnSacPaginatorSchema, item: hsnSacCodeSchema },
  "tax-rates": { list: taxRatePaginatorSchema, item: taxRateSchema },
} as const;

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned a malformed reference-data response.",
  });
}

function parseItem<T>(schema: ZodType<T>, response: unknown): T {
  const bare = schema.safeParse(response);
  if (bare.success) return bare.data;
  if (response && typeof response === "object" && "data" in response) {
    const wrapped = schema.safeParse(response.data);
    if (wrapped.success) return wrapped.data;
  }
  throw contractError();
}

export class RealReferenceDataSource implements ReferenceDataSource {
  private async list<T>(
    companyId: string,
    resource: Resource,
    schema: ZodType<ReferencePage<T>>,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ): Promise<ReferencePage<T>> {
    etagCache.switchTo(companyId);
    const key = `${resource}:${params.per_page}:${params.page}`;
    const cached = etagCache.get<CacheEntry>(companyId, key);
    const headers = new Headers();
    if (cached?.etag) headers.set("If-None-Match", cached.etag);
    let responseStatus = 0;
    let responseEtag: string | null = null;
    const search = new URLSearchParams({
      per_page: String(params.per_page),
      page: String(params.page),
    });
    const response = await apiRequest<unknown>(
      `/api/v1/masters/${resource}?${search}`,
      {
        scope: "company",
        companyId,
        signal,
        headers,
        onResponse: (result) => {
          responseStatus = result.status;
          responseEtag = result.headers.get("etag");
        },
      },
    );
    if (responseStatus === 304) {
      if (cached) return cached.data as ReferencePage<T>;
      throw contractError();
    }
    const parsed = schema.safeParse(response);
    if (!parsed.success) {
      if (
        response &&
        typeof response === "object" &&
        "data" in response &&
        response.data &&
        typeof response.data === "object" &&
        "data" in response.data
      ) {
        const wrapped = schema.safeParse(response.data);
        if (wrapped.success) {
          if (responseEtag) {
            etagCache.set(companyId, key, {
              etag: responseEtag,
              data: wrapped.data,
            });
          }
          return wrapped.data;
        }
      }
      throw contractError();
    }
    if (responseEtag) {
      etagCache.set(companyId, key, {
        etag: responseEtag,
        data: parsed.data,
      });
    }
    return parsed.data;
  }

  private async mutate<T>(
    companyId: string,
    resource: Resource,
    id: string | undefined,
    method: "POST" | "PUT" | "PATCH",
    schema: ZodType<T>,
    input: unknown,
  ): Promise<T> {
    const path = `/api/v1/masters/${resource}${id ? `/${encodeURIComponent(id)}` : ""}`;
    const response = await apiRequest<unknown>(path, {
      scope: "company",
      companyId,
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    etagCache.clear();
    return parseItem(schema, response);
  }

  private async archive(companyId: string, resource: Resource, id: string) {
    await apiRequest<void>(
      `/api/v1/masters/${resource}/${encodeURIComponent(id)}`,
      { scope: "company", companyId, method: "DELETE" },
    );
    etagCache.clear();
  }

  listUnits(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ) {
    return this.list(
      companyId,
      "units",
      resourceSchemas.units.list,
      params,
      signal,
    );
  }

  listHsnSacCodes(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ) {
    return this.list(
      companyId,
      "hsn-sac-codes",
      resourceSchemas["hsn-sac-codes"].list,
      params,
      signal,
    );
  }

  listTaxRates(
    companyId: string,
    params: ReferencePageParams,
    signal?: AbortSignal,
  ) {
    return this.list(
      companyId,
      "tax-rates",
      resourceSchemas["tax-rates"].list,
      params,
      signal,
    );
  }

  async createUnit(companyId: string, input: UnitInput) {
    return this.mutate(
      companyId,
      "units",
      undefined,
      "POST",
      resourceSchemas.units.item,
      unitInputSchema.parse(input),
    );
  }

  async updateUnit(companyId: string, id: string, input: UnitInput) {
    return this.mutate(
      companyId,
      "units",
      id,
      "PUT",
      resourceSchemas.units.item,
      unitInputSchema.parse(input),
    );
  }

  archiveUnit(companyId: string, id: string) {
    return this.archive(companyId, "units", id);
  }

  async restoreUnit(companyId: string, id: string) {
    return this.mutate(
      companyId,
      "units",
      id,
      "PATCH",
      resourceSchemas.units.item,
      {
        is_active: true,
      },
    );
  }

  async createHsnSacCode(companyId: string, input: HsnSacInput) {
    return this.mutate(
      companyId,
      "hsn-sac-codes",
      undefined,
      "POST",
      resourceSchemas["hsn-sac-codes"].item,
      hsnSacInputSchema.parse(input),
    );
  }

  async updateHsnSacCode(companyId: string, id: string, input: HsnSacInput) {
    return this.mutate(
      companyId,
      "hsn-sac-codes",
      id,
      "PUT",
      resourceSchemas["hsn-sac-codes"].item,
      hsnSacInputSchema.parse(input),
    );
  }

  archiveHsnSacCode(companyId: string, id: string) {
    return this.archive(companyId, "hsn-sac-codes", id);
  }

  async restoreHsnSacCode(companyId: string, id: string) {
    return this.mutate(
      companyId,
      "hsn-sac-codes",
      id,
      "PATCH",
      resourceSchemas["hsn-sac-codes"].item,
      { is_active: true },
    );
  }

  async createTaxRate(companyId: string, input: TaxRateInput) {
    return this.mutate(
      companyId,
      "tax-rates",
      undefined,
      "POST",
      resourceSchemas["tax-rates"].item,
      taxRateInputSchema.parse(input),
    );
  }

  async updateTaxRate(companyId: string, id: string, input: TaxRateInput) {
    return this.mutate(
      companyId,
      "tax-rates",
      id,
      "PUT",
      resourceSchemas["tax-rates"].item,
      taxRateInputSchema.parse(input),
    );
  }

  archiveTaxRate(companyId: string, id: string) {
    return this.archive(companyId, "tax-rates", id);
  }

  async restoreTaxRate(companyId: string, id: string) {
    return this.mutate(
      companyId,
      "tax-rates",
      id,
      "PATCH",
      resourceSchemas["tax-rates"].item,
      { is_active: true },
    );
  }
}

export function clearReferenceDataCache(): void {
  etagCache.clear();
}

export async function getReferenceDataSource(): Promise<ReferenceDataSource> {
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MOCK_API !== "true") {
    return new RealReferenceDataSource();
  }
  const parts = ["./reference", "Mock", "DataSource"];
  const module = await import(/* @vite-ignore */ parts.join(""));
  return new module.MockReferenceDataSource();
}
