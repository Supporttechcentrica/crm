import { ApiError, apiRequest } from "../../shared/api/httpClient";
import {
  gstStatesResponseSchema,
  partyEnvelopeSchema,
  partyPaginatorSchema,
  partySchema,
} from "../../shared/api/masterSchemas.mjs";
import type { Party } from "./types";

export type PartyListParams = {
  q?: string;
  type?: "customer" | "vendor" | "both";
  is_active?: boolean;
  per_page: number;
  page: number;
};

export type PartyListResult = {
  data: Party[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

export type PartyMutationInput = {
  type: "customer" | "vendor" | "both";
  display_name: string;
  legal_name?: string | null;
  gstin?: string | null;
  email?: string | null;
  phone?: string | null;
  state_code?: string | null;
  is_active?: boolean;
  billing_address?: Record<string, unknown> | null;
  shipping_address?: Record<string, unknown> | null;
};

export interface PartyDataSource {
  list(
    companyId: string,
    params: PartyListParams,
    signal?: AbortSignal,
  ): Promise<PartyListResult>;
  get(companyId: string, id: string, signal?: AbortSignal): Promise<Party>;
  create(companyId: string, input: PartyMutationInput): Promise<Party>;
  update(
    companyId: string,
    id: string,
    input: Partial<PartyMutationInput>,
    method?: "PATCH" | "PUT",
  ): Promise<Party>;
  archive(companyId: string, id: string): Promise<void>;
  restore(companyId: string, id: string): Promise<Party>;
}

function contractError(
  message = "The server returned a malformed party response.",
) {
  return new ApiError({ status: 502, kind: "contract", message });
}

function partyPayload(value: unknown): Party {
  const parsed = partySchema.safeParse(value);
  if (parsed.success) return parsed.data as Party;
  const envelope = partyEnvelopeSchema.safeParse(value);
  if (envelope.success) return envelope.data.data as Party;
  throw contractError();
}

export class RealPartyDataSource implements PartyDataSource {
  async list(companyId: string, params: PartyListParams, signal?: AbortSignal) {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.type) search.set("type", params.type);
    if (params.is_active !== undefined)
      search.set("is_active", params.is_active ? "true" : "false");
    search.set("per_page", String(params.per_page));
    search.set("page", String(params.page));
    const response = await apiRequest<unknown>(`/api/v1/parties?${search}`, {
      scope: "company",
      companyId,
      signal,
    });
    const parsed = partyPaginatorSchema.safeParse(response);
    if (!parsed.success) throw contractError();
    return parsed.data as PartyListResult;
  }

  async get(companyId: string, id: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      `/api/v1/parties/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        signal,
      },
    );
    return partyPayload(response);
  }

  async create(companyId: string, input: PartyMutationInput) {
    const response = await apiRequest<unknown>("/api/v1/parties", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return partyPayload(response);
  }

  async update(
    companyId: string,
    id: string,
    input: Partial<PartyMutationInput>,
    method: "PATCH" | "PUT" = "PATCH",
  ) {
    const response = await apiRequest<unknown>(
      `/api/v1/parties/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    return partyPayload(response);
  }

  async archive(companyId: string, id: string) {
    await apiRequest<void>(`/api/v1/parties/${encodeURIComponent(id)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
    });
  }

  async restore(companyId: string, id: string) {
    return this.update(companyId, id, { is_active: true });
  }
}

export function isPartyMockMode(): boolean {
  return !import.meta.env.PROD && import.meta.env.VITE_USE_MOCK_API === "true";
}

export async function getPartyDataSource(): Promise<PartyDataSource> {
  if (!import.meta.env.DEV || !isPartyMockMode()) {
    return new RealPartyDataSource();
  }
  const parts = ["./party", "Mock", "DataSource"];
  const module = await import(/* @vite-ignore */ parts.join(""));
  return new module.MockPartyDataSource();
}

export type StateOption = { code: string; name: string };

export async function getGstStates(
  signal?: AbortSignal,
): Promise<StateOption[]> {
  const response = await apiRequest<unknown>("/api/v1/gst/states", {
    scope: "public",
    signal,
  });
  const parsed = gstStatesResponseSchema.safeParse(response);
  if (!parsed.success)
    throw contractError("The server returned a malformed GST states response.");
  return parsed.data.data as StateOption[];
}

export async function getStates(): Promise<StateOption[]> {
  if (import.meta.env.DEV && isPartyMockMode()) {
    const parts = ["./party", "Mock", "DataSource"];
    const module = await import(/* @vite-ignore */ parts.join(""));
    return module.mockStates;
  }
  return getGstStates();
}
