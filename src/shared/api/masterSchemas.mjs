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

const variantAttributesSchema = z.preprocess(
  (value) => (Array.isArray(value) && value.length === 0 ? {} : value),
  z.record(z.string(), z.string()),
);

export const productVariantSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  sku: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  attributes: variantAttributesSchema.optional().default({}),
  is_default: z.boolean(),
  is_active: z.boolean(),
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

const productBaseShape = {
  id: z.union([z.string(), z.number()]).transform(String),
  type: z.enum(["product", "service"]),
  name: z.string(),
  sku: z.string(),
  unit_id: z.union([z.string(), z.number()]).transform(String),
  hsn_sac_code_id: z.union([z.string(), z.number()]).transform(String),
  tax_rate_id: z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((value) =>
      value === null || value === undefined ? null : String(value),
    ),
  is_active: z.boolean(),
  tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
  variants_count: z.number().int().min(0).optional(),
  description: z.string().nullable().optional(),
};

export const productSchema = z.object({
  ...productBaseShape,
  unit: referenceUnitSchema.optional(),
  hsnSacCode: hsnSacCodeSchema.optional(),
  taxRate: taxRateSchema.optional(),
  variants: z.array(productVariantSchema).optional(),
});

export const productListSchema = productSchema.extend({
  sku: z.string().optional(),
});

export const productDetailSchema = z.object(productBaseShape);

export const productPaginatorSchema = paginatorSchema.extend({
  data: z.array(productListSchema),
});

export const productVariantInputSchema = z.object({
  name: z.string().trim().min(1),
  sku: z.string().trim().nullable().optional(),
  barcode: z.string().trim().nullable().optional(),
  attributes: z.record(z.string(), z.string()).default({}),
  is_default: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export const productInputSchema = z
  .object({
    type: z.enum(["product", "service"]),
    name: z.string().trim().min(1),
    sku: z.string().trim().min(1),
    unit_id: z.union([z.string().trim().min(1), z.number()]).transform(String),
    hsn_sac_code_id: z
      .union([z.string().trim().min(1), z.number()])
      .transform(String),
    tax_rate_id: z
      .union([z.string().trim().min(1), z.number(), z.null()])
      .optional()
      .transform((value) =>
        value === null || value === undefined ? null : String(value),
      ),
    description: z.string().trim().nullable().optional(),
    is_active: z.boolean().optional(),
    tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
    variants: z.array(productVariantInputSchema).optional(),
  })
  .superRefine((value, context) => {
    if (
      value.type === "service" &&
      value.tracking_mode !== undefined &&
      value.tracking_mode !== "none"
    ) {
      context.addIssue({
        code: "custom",
        path: ["tracking_mode"],
        message: "Services must use tracking mode none.",
      });
    }
    if (
      value.variants &&
      value.variants.length > 0 &&
      value.variants.filter((variant) => variant.is_default).length !== 1
    ) {
      context.addIssue({
        code: "custom",
        path: ["variants"],
        message: "Choose exactly one default variant.",
      });
    }
  });

export const productEnvelopeSchema = z.object({ data: productSchema });

export const unitInputSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  symbol: z.string().trim().nullable().optional(),
  is_active: z.boolean().optional(),
});

export const hsnSacInputSchema = z
  .object({
    code: z.string().trim(),
    type: z.enum(["hsn", "sac"]),
    description: z.string().trim().nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    const valid =
      value.type === "hsn"
        ? /^(?:\d{2}|\d{4}|\d{6}|\d{8})$/.test(value.code)
        : /^\d{6}$/.test(value.code);
    if (!valid) {
      context.addIssue({
        code: "custom",
        path: ["code"],
        message:
          value.type === "hsn"
            ? "HSN must contain 2, 4, 6, or 8 digits."
            : "SAC must contain exactly 6 digits.",
      });
    }
  });

export const taxRateInputSchema = z.object({
  name: z.string().trim().min(1),
  type: z.enum(["gst", "cess", "tds", "tcs"]),
  rate: z
    .union([
      z.number(),
      z
        .string()
        .regex(/^\d+(?:\.\d+)?$/)
        .transform(Number),
    ])
    .pipe(z.number().min(0).max(100)),
  effective_from: z.string().trim().nullable().optional(),
  effective_to: z.string().trim().nullable().optional(),
  is_active: z.boolean().optional(),
});

export const unitPaginatorSchema = paginatorSchema.extend({
  data: z.array(referenceUnitSchema),
});

export const hsnSacPaginatorSchema = paginatorSchema.extend({
  data: z.array(hsnSacCodeSchema),
});

export const taxRatePaginatorSchema = paginatorSchema.extend({
  data: z.array(taxRateSchema),
});

export const unitEnvelopeSchema = z.object({ data: referenceUnitSchema });
export const hsnSacEnvelopeSchema = z.object({ data: hsnSacCodeSchema });
export const taxRateEnvelopeSchema = z.object({ data: taxRateSchema });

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
