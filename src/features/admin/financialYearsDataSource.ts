import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const financialYearSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    name: z.string(),
    start_date: z.string(),
    end_date: z.string(),
    status: z.enum(["open", "closed"]),
    is_current: z.boolean().optional(),
    legal_entity_id: z.union([z.string(), z.number()]).nullable().optional(),
  })
  .passthrough();

export type FinancialYear = z.infer<typeof financialYearSchema>;

export type FinancialYearInput = {
  name: string;
  start_date: string;
  end_date: string;
  status: "open" | "closed";
  is_current: boolean;
  legal_entity_id?: string;
};

export interface FinancialYearsDataSource {
  list(companyId: string, signal?: AbortSignal): Promise<FinancialYear[]>;
  create(companyId: string, input: FinancialYearInput): Promise<FinancialYear>;
}

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned malformed financial-year data.",
  });
}

function parseList(value: unknown): FinancialYear[] {
  const parsed = z.array(financialYearSchema).safeParse(value);
  if (parsed.success) return parsed.data;
  if (value && typeof value === "object" && "data" in value) {
    return parseList(value.data);
  }
  throw contractError();
}

function parseItem(value: unknown): FinancialYear {
  const parsed = financialYearSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (value && typeof value === "object" && "data" in value) {
    return parseItem(value.data);
  }
  throw contractError();
}

export class RealFinancialYearsDataSource implements FinancialYearsDataSource {
  async list(companyId: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>("/api/v1/financial-years", {
      scope: "company",
      companyId,
      signal,
    });
    return parseList(response);
  }

  async create(
    companyId: string,
    input: FinancialYearInput,
  ): Promise<FinancialYear> {
    const response = await apiRequest<unknown>("/api/v1/financial-years", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return parseItem(response);
  }
}

export async function getFinancialYearsDataSource(): Promise<FinancialYearsDataSource> {
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MOCK_API !== "true") {
    return new RealFinancialYearsDataSource();
  }
  const module = await import("./financialYearsMockDataSource");
  return new module.MockFinancialYearsDataSource();
}
