import { ApiError, apiRequest } from "../../shared/api/httpClient";
import {
  gstStatesResponseSchema,
  partyEnvelopeSchema,
  partyPaginatorSchema,
  partySchema,
} from "../../shared/api/masterSchemas.mjs";
import type { Party, PartyType, SecurityAdvanceInput } from "./types";

export type PartyListParams = {
  q?: string;
  type?: "customer" | "vendor" | "both";
  is_active?: boolean;
  sort?: PartySort;
  per_page: number;
  page: number;
};

export type PartySort =
  "latest" | "oldest" | "ascending" | "descending" | "asc" | "desc";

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
  security_advance?: SecurityAdvanceInput | null;
};

export interface PartyDataSource {
  list(
    companyId: string,
    params: PartyListParams,
    signal?: AbortSignal,
  ): Promise<PartyListResult>;
  get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
    type?: PartyType,
  ): Promise<Party>;
  create(companyId: string, input: PartyMutationInput): Promise<Party>;
  update(
    companyId: string,
    id: string,
    input: Partial<PartyMutationInput>,
    method?: "PATCH" | "PUT",
  ): Promise<Party>;
  archive(companyId: string, id: string): Promise<void>;
  deleteCustomer(companyId: string, id: string): Promise<void>;
  deleteVendor(companyId: string, id: string): Promise<void>;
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
    if (params.sort) search.set("sort", params.sort);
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

  async get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
    type?: PartyType,
  ) {
    const typeQuery = type ? `?type=${encodeURIComponent(type)}` : "";
    const endpoint =
      type === "customer"
        ? `/api/v1/customers/${encodeURIComponent(id)}`
        : type === "vendor"
          ? `/api/v1/vendors/${encodeURIComponent(id)}`
          : `/api/v1/parties/${encodeURIComponent(id)}${typeQuery}`;
    const response = await apiRequest<unknown>(endpoint, {
      scope: "company",
      companyId,
      signal,
    });
    return partyPayload(response);
  }

  async create(companyId: string, input: PartyMutationInput) {
    const endpoint =
      input.type === "customer"
        ? "/api/v1/customers"
        : input.type === "vendor"
          ? "/api/v1/vendors"
          : "/api/v1/parties";
    const response = await apiRequest<unknown>(endpoint, {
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
    const includesSecurityAdvance = Object.prototype.hasOwnProperty.call(
      input,
      "security_advance",
    );
    const endpoint =
      input.type === "customer" || includesSecurityAdvance
        ? `/api/v1/customers/${encodeURIComponent(id)}`
        : input.type === "vendor"
          ? `/api/v1/vendors/${encodeURIComponent(id)}`
          : `/api/v1/parties/${encodeURIComponent(id)}`;
    const response = await apiRequest<unknown>(endpoint, {
      scope: "company",
      companyId,
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return partyPayload(response);
  }

  async archive(companyId: string, id: string) {
    await apiRequest<void>(`/api/v1/parties/${encodeURIComponent(id)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
    });
  }

  async deleteCustomer(companyId: string, id: string) {
    await apiRequest<void>(`/api/v1/customers/${encodeURIComponent(id)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
    });
  }

  async deleteVendor(companyId: string, id: string) {
    await apiRequest<void>(`/api/v1/vendors/${encodeURIComponent(id)}`, {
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

export type GstRegistrationDetails = {
  legalName?: string;
  tradeName?: string;
  addressLine1?: string;
  city?: string;
  postalCode?: string;
};

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function textValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function firstText(
  records: Array<Record<string, unknown> | undefined>,
  keys: string[],
): string | undefined {
  for (const record of records) {
    if (!record) continue;
    for (const key of keys) {
      const value = textValue(record[key]);
      if (value) return value;
    }
  }
  return undefined;
}

export async function getGstDetails(
  gstin: string,
  signal?: AbortSignal,
): Promise<GstRegistrationDetails> {
  const normalizedGstin = gstin.trim().toUpperCase();
  const response = await apiRequest<unknown>("/api/v1/gst/fetch-details", {
    scope: "public",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gstin: normalizedGstin }),
    signal,
  });
  const envelope = recordValue(response);
  const provider = recordValue(envelope?.provider);
  if (
    !provider ||
    typeof envelope?.gstin !== "string" ||
    envelope.gstin.trim().toUpperCase() !== normalizedGstin
  ) {
    throw contractError(
      "The server returned malformed GST registration details.",
    );
  }

  const data = recordValue(provider.data);
  const result = recordValue(provider.result);
  const taxpayer =
    recordValue(provider.taxpayer_info) ??
    recordValue(provider.taxpayerInfo) ??
    recordValue(provider.taxpayer) ??
    recordValue(provider.gstin_details) ??
    recordValue(provider.gstinDetails);
  const info =
    recordValue(data?.taxpayerInfo) ?? recordValue(data?.taxpayer_info);
  const records = [provider, data, result, taxpayer, info];
  const principalPlace = records
    .map(
      (record) =>
        recordValue(record?.principal_place_of_business) ??
        recordValue(record?.principalPlaceOfBusiness) ??
        recordValue(record?.pradr),
    )
    .find((value) => value !== undefined);
  const address =
    records
      .map((record) => recordValue(record?.address))
      .find((value) => value !== undefined) ??
    recordValue(principalPlace?.address) ??
    recordValue(principalPlace?.addr);
  const addressLine1 = firstText(
    [address, principalPlace, ...records],
    ["address_line1", "addressLine1", "address", "adr"],
  );
  const addressParts = [
    firstText([address], ["floor_no", "floorNo", "flno"]),
    firstText([address], ["building_name", "buildingName", "bnm"]),
    firstText([address], ["building_number", "buildingNumber", "bno"]),
    firstText([address], ["street", "st"]),
    firstText([address], ["locality", "location", "loc"]),
  ].filter((part): part is string => Boolean(part));
  const finalAddressLine1 =
    addressLine1 ??
    (addressParts.length > 0 ? addressParts.join(", ") : undefined);
  const details: GstRegistrationDetails = {
    legalName: firstText(records, [
      "legal_name",
      "legalName",
      "lgnm",
      "legal_name_of_business",
      "legalNameOfBusiness",
    ]),
    tradeName: firstText(records, [
      "trade_name",
      "tradeName",
      "tradeNam",
      "tradenm",
    ]),
    addressLine1: finalAddressLine1,
    city:
      firstText([address], ["city", "district", "dst"]) ??
      firstText([principalPlace, ...records], ["city", "district", "dst"]),
    postalCode:
      firstText([address], ["postal_code", "postalCode", "pincode", "pncd"]) ??
      firstText(
        [principalPlace, ...records],
        ["postal_code", "postalCode", "pincode", "pncd"],
      ),
  };
  if (!Object.values(details).some(Boolean)) {
    throw contractError(
      "GST registration was found, but the provider returned no details that can be filled automatically.",
    );
  }
  return {
    ...details,
  };
}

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
