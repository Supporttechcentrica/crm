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

export type ReferenceUnit = {
  id: string;
  code: string;
  name: string;
  symbol?: string | null;
  is_active: boolean;
};

export type HsnSacCode = {
  id: string;
  code: string;
  type: "hsn" | "sac";
  description?: string | null;
  is_active?: boolean;
};

export type TaxRate = {
  id: string;
  name: string;
  type: "gst" | "cess" | "tds" | "tcs";
  rate: string;
  effective_from?: string | null;
  effective_to?: string | null;
  is_active: boolean;
};

export type ProductVariant = {
  id: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  attributes: Record<string, string>;
  is_default: boolean;
  is_active: boolean;
};

export type Product = {
  id: string;
  type: "product" | "service";
  name: string;
  sku: string;
  unit_id: string;
  hsn_sac_code_id: string;
  tax_rate_id: string | null;
  is_active: boolean;
  tracking_mode?: "none" | "batch" | "serial";
  variants_count?: number;
  description?: string | null;
  unit?: ReferenceUnit;
  hsnSacCode?: HsnSacCode;
  taxRate?: TaxRate;
  variants?: ProductVariant[];
};

export type ProductListItem = Omit<Product, "sku"> & {
  sku?: string;
};

export type ProductVariantInput = {
  name: string;
  sku?: string | null;
  barcode?: string | null;
  attributes?: Record<string, string>;
  is_default?: boolean;
  is_active?: boolean;
};

export type ProductInput = {
  type: "product" | "service";
  name: string;
  sku: string;
  unit_id: string | number;
  hsn_sac_code_id: string | number;
  tax_rate_id?: string | number | null;
  description?: string | null;
  is_active?: boolean;
  tracking_mode?: "none" | "batch" | "serial";
  variants?: ProductVariantInput[];
};

export type ProductVariantInputOutput = ProductVariantInput & {
  attributes: Record<string, string>;
  is_default: boolean;
  is_active: boolean;
};

export type ProductInputOutput = Omit<
  ProductInput,
  "unit_id" | "hsn_sac_code_id" | "tax_rate_id" | "variants"
> & {
  unit_id: string;
  hsn_sac_code_id: string;
  tax_rate_id: string | null;
  variants?: ProductVariantInputOutput[];
};

export type UnitInput = {
  code: string;
  name: string;
  symbol?: string | null;
  is_active?: boolean;
};

export type HsnSacInput = {
  code: string;
  type: "hsn" | "sac";
  description?: string | null;
  is_active?: boolean;
};

export type TaxRateInput = {
  name: string;
  type: "gst" | "cess" | "tds" | "tcs";
  rate: string | number;
  effective_from?: string | null;
  effective_to?: string | null;
  is_active?: boolean;
};

export type TaxRateInputOutput = Omit<TaxRateInput, "rate"> & {
  rate: number;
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
export const productSchema: ZodType<Product>;
export const productListSchema: ZodType<ProductListItem>;
export const productDetailSchema: ZodType<Product>;
export const productEnvelopeSchema: ZodType<{ data: Product }>;
export const productPaginatorSchema: ZodType<{
  data: ProductListItem[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}>;
export const productInputSchema: ZodType<ProductInputOutput, ProductInput>;
export const productVariantSchema: ZodType<ProductVariant>;
export const productVariantInputSchema: ZodType<
  ProductVariantInputOutput,
  ProductVariantInput
>;
export const referenceUnitSchema: ZodType<ReferenceUnit>;
export const hsnSacCodeSchema: ZodType<HsnSacCode>;
export const taxRateSchema: ZodType<TaxRate>;
export const unitInputSchema: ZodType<UnitInput, UnitInput>;
export const hsnSacInputSchema: ZodType<HsnSacInput, HsnSacInput>;
export const taxRateInputSchema: ZodType<TaxRateInputOutput, TaxRateInput>;
export const unitPaginatorSchema: ZodType<{
  data: ReferenceUnit[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}>;
export const hsnSacPaginatorSchema: ZodType<{
  data: HsnSacCode[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}>;
export const taxRatePaginatorSchema: ZodType<{
  data: TaxRate[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}>;
export const unitEnvelopeSchema: ZodType<{ data: ReferenceUnit }>;
export const hsnSacEnvelopeSchema: ZodType<{ data: HsnSacCode }>;
export const taxRateEnvelopeSchema: ZodType<{ data: TaxRate }>;
