import { z } from "zod";

export const paginatorSchema = z.object({
  data: z.array(z.unknown()),
  current_page: z.number().int().min(1),
  last_page: z.number().int().min(1),
  per_page: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
});

export const addressSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String).optional(),
  type: z.enum(["billing", "shipping"]).optional(),
  name: z.string().nullable().optional(),
  address_line1: z.string(),
  address_line2: z.string().nullable().optional(),
  city: z.string(),
  state_code: z.string().nullable().optional(),
  postal_code: z.string().nullable().optional(),
  country: z.string().default("IN"),
});

export const partySchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  type: z.enum(["customer", "vendor", "both"]),
  display_name: z.string(),
  legal_name: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  state_code: z.string().nullable().optional(),
  is_active: z.boolean(),
  addresses: z.array(addressSchema).optional().default([]),
});

export const partyEnvelopeSchema = z.object({
  data: partySchema,
});

export const partyPaginatorSchema = paginatorSchema.extend({
  data: z.array(partySchema),
});

export const productVariantSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  sku: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  attributes: z.record(z.string(), z.string()).optional().default({}),
  is_default: z.boolean(),
  is_active: z.boolean(),
});

export const productSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  type: z.enum(["product", "service"]),
  name: z.string(),
  sku: z.string(),
  unit_id: z.union([z.string(), z.number()]).transform(String),
  hsn_sac_code_id: z.union([z.string(), z.number()]).transform(String),
  tax_rate_id: z
    .union([z.string(), z.number(), z.null()])
    .transform((value) => (value === null ? null : String(value))),
  is_active: z.boolean(),
  variants_count: z.number().int().min(0).optional(),
  description: z.string().nullable().optional(),
  unit: z.unknown().optional(),
  hsnSacCode: z.unknown().optional(),
  taxRate: z.unknown().optional(),
  variants: z.array(productVariantSchema).optional(),
});

export const productPaginatorSchema = paginatorSchema.extend({
  data: z.array(productSchema),
});

export const referenceUnitSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  code: z.string(),
  name: z.string(),
  symbol: z.string().nullable().optional(),
  is_active: z.boolean(),
});

export const hsnSacCodeSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  code: z.string(),
  type: z.enum(["hsn", "sac"]),
  description: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
});

export const taxRateSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  type: z.enum(["gst", "cess", "tds", "tcs"]),
  rate: z.union([z.string(), z.number()]).transform(String),
  effective_from: z.string().nullable().optional(),
  effective_to: z.string().nullable().optional(),
  is_active: z.boolean(),
});

export const stateSchema = z.object({
  code: z.string(),
  name: z.string(),
});

export const gstStatesResponseSchema = z.object({
  data: z.array(stateSchema),
});

export const gstValidateResponseSchema = z.object({
  valid: z.boolean(),
  gstin: z.string(),
  state: z.object({ code: z.string(), name: z.string() }).nullable(),
  verification: z.literal("format_only"),
});
