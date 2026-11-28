import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const companyProfileSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String).optional(),
  legal_name: z.string(),
  trade_name: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  pan: z.string().nullable().optional(),
  company_code: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  state_code: z.string().nullable().optional(),
  postal_code: z.string().nullable().optional(),
  currency: z.string().nullable().optional(),
});

const sellerSettingsSchema = z
  .object({
    logo_data_uri: z.string().nullable().optional(),
    upi_qr_code_data_uri: z.string().nullable().optional(),
    signature_data_uri: z.string().nullable().optional(),
    powered_by_logo_data_uri: z.string().nullable().optional(),
    upi_id: z.string().nullable().optional(),
    bank_name: z.string().nullable().optional(),
    account_holder: z.string().nullable().optional(),
    account_number: z.string().nullable().optional(),
    ifsc: z.string().nullable().optional(),
    branch: z.string().nullable().optional(),
    logo_path: z.string().nullable().optional(),
    upi_qr_code_path: z.string().nullable().optional(),
    signature_stamp_path: z.string().nullable().optional(),
    powered_by_logo_path: z.string().nullable().optional(),
  })
  .passthrough();

export type CompanyProfile = z.infer<typeof companyProfileSchema>;
export type CompanyProfileInput = Omit<CompanyProfile, "id">;
export type CompanySellerSettings = z.infer<typeof sellerSettingsSchema>;
export type CompanySellerImageType =
  "logo" | "signature" | "upi_qr_code" | "powered_by_logo";
export type CompanySellerSettingsUpdate = Partial<
  Pick<
    CompanySellerSettings,
    | "logo_path"
    | "upi_qr_code_path"
    | "signature_stamp_path"
    | "powered_by_logo_path"
    | "upi_id"
    | "bank_name"
    | "account_holder"
    | "account_number"
    | "ifsc"
    | "branch"
  >
>;

export interface CompanySettingsDataSource {
  getProfile(companyId: string, signal?: AbortSignal): Promise<CompanyProfile>;
  updateProfile(companyId: string, input: CompanyProfileInput): Promise<void>;
  getSellerSettings(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<CompanySellerSettings>;
  updateSellerSettings(
    companyId: string,
    input: CompanySellerSettingsUpdate,
  ): Promise<CompanySellerSettings>;
  uploadSellerImage(
    companyId: string,
    imageType: CompanySellerImageType,
    image: File,
  ): Promise<CompanySellerSettings>;
}

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned malformed company settings.",
  });
}

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function unwrapRecord(
  value: unknown,
  wrappers: string[],
): Record<string, unknown> {
  let current = objectRecord(value);
  for (let depth = 0; current && depth < 3; depth += 1) {
    const nested = wrappers
      .map((key) => objectRecord(current?.[key]))
      .find((record) => record !== undefined);
    if (!nested) return current;
    current = nested;
  }
  return current ?? {};
}

function parseProfile(value: unknown): CompanyProfile {
  const parsed = companyProfileSchema.safeParse(
    unwrapRecord(value, ["data", "company"]),
  );
  if (!parsed.success) throw contractError();
  return parsed.data;
}

function parseSellerSettings(value: unknown): CompanySellerSettings {
  const parsed = sellerSettingsSchema.safeParse(
    unwrapRecord(value, ["data", "seller_settings", "settings"]),
  );
  if (!parsed.success) throw contractError();
  return parsed.data;
}

export class RealCompanySettingsDataSource implements CompanySettingsDataSource {
  async getProfile(companyId: string, signal?: AbortSignal) {
    return parseProfile(
      await apiRequest<unknown>("/api/v1/company", {
        scope: "company",
        companyId,
        signal,
      }),
    );
  }

  async updateProfile(companyId: string, input: CompanyProfileInput) {
    await apiRequest<unknown>("/api/v1/company", {
      scope: "company",
      companyId,
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  async getSellerSettings(companyId: string, signal?: AbortSignal) {
    return parseSellerSettings(
      await apiRequest<unknown>("/api/v1/company/seller-settings", {
        scope: "company",
        companyId,
        signal,
      }),
    );
  }

  async updateSellerSettings(
    companyId: string,
    input: CompanySellerSettingsUpdate,
  ) {
    return parseSellerSettings(
      await apiRequest<unknown>("/api/v1/company/seller-settings", {
        scope: "company",
        companyId,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    );
  }

  async uploadSellerImage(
    companyId: string,
    imageType: CompanySellerImageType,
    image: File,
  ) {
    const body = new FormData();
    body.set("image_type", imageType);
    body.set("image", image);
    return parseSellerSettings(
      await apiRequest<unknown>("/api/v1/company/seller-settings/images", {
        scope: "company",
        companyId,
        method: "POST",
        body,
      }),
    );
  }
}

export function getCompanySettingsDataSource(): CompanySettingsDataSource {
  return new RealCompanySettingsDataSource();
}
