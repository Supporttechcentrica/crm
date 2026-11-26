import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const createdCompanySchema = z.object({
  data: z.object({
    id: z.union([z.string().min(1), z.number()]).transform(String),
  }),
});

export type CreateCompanyInput = {
  legal_name: string;
  trade_name?: string;
  gstin?: string;
  email?: string;
  phone?: string;
  address?: string;
  state_code?: string;
  postal_code?: string;
  currency?: string;
};

export interface CompanyDataSource {
  createCompany(input: CreateCompanyInput): Promise<string>;
}

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned a malformed company creation response.",
  });
}

export class RealCompanyDataSource implements CompanyDataSource {
  async createCompany(input: CreateCompanyInput): Promise<string> {
    const response = await apiRequest<unknown>("/api/v1/companies", {
      scope: "user",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const parsed = createdCompanySchema.safeParse(response);
    if (!parsed.success) throw contractError();
    return parsed.data.data.id;
  }
}

export function getCompanyDataSource(): CompanyDataSource {
  return new RealCompanyDataSource();
}
