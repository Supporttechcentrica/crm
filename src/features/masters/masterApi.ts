import { apiRequest } from "../../shared/api/httpClient";

export type PartyInput = {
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

export function listParties(
  companyId: string,
  params: URLSearchParams,
  signal?: AbortSignal,
) {
  return apiRequest<unknown>(`/api/v1/parties?${params}`, {
    scope: "company",
    companyId,
    signal,
  });
}

export function getParty(companyId: string, id: string) {
  return apiRequest<unknown>(`/api/v1/parties/${encodeURIComponent(id)}`, {
    scope: "company",
    companyId,
  });
}

export function createParty(companyId: string, body: PartyInput) {
  return apiRequest<unknown>("/api/v1/parties", {
    scope: "company",
    companyId,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateParty(
  companyId: string,
  id: string,
  body: Partial<PartyInput>,
) {
  return apiRequest<unknown>(`/api/v1/parties/${encodeURIComponent(id)}`, {
    scope: "company",
    companyId,
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function archiveParty(companyId: string, id: string) {
  return apiRequest<void>(`/api/v1/parties/${encodeURIComponent(id)}`, {
    scope: "company",
    companyId,
    method: "DELETE",
  });
}
