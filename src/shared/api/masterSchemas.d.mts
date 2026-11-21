import type { ZodType } from "zod";

export type Address = {
  id?: string;
  type?: "billing" | "shipping";
  name?: string | null;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state_code?: string | null;
  postal_code?: string | null;
  country: string;
};

export type Party = {
  id: string;
  type: "customer" | "vendor" | "both";
  display_name: string;
  legal_name?: string | null;
  gstin?: string | null;
  email?: string | null;
  phone?: string | null;
  state_code?: string | null;
  is_active: boolean;
  addresses: Address[];
};

export const addressSchema: ZodType<Address>;
export const partySchema: ZodType<Party>;
export const partyEnvelopeSchema: ZodType<{ data: Party }>;
export const partyPaginatorSchema: ZodType<{
  data: Party[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}>;
export const paginatorSchema: ZodType<unknown>;
export const stateSchema: ZodType<{ code: string; name: string }>;
export const gstStatesResponseSchema: ZodType<{
  data: Array<{ code: string; name: string }>;
}>;
export const gstValidateResponseSchema: ZodType<{
  valid: boolean;
  gstin: string;
  state: { code: string; name: string } | null;
  verification: "format_only";
}>;
export const productSchema: ZodType<unknown>;
export const productPaginatorSchema: ZodType<unknown>;
export const referenceUnitSchema: ZodType<unknown>;
export const hsnSacCodeSchema: ZodType<unknown>;
export const taxRateSchema: ZodType<unknown>;
export const productVariantSchema: ZodType<unknown>;
