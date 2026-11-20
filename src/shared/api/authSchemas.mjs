import { z } from "zod";

export const userProfileSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  email: z.string().email(),
  last_login_at: z.string().nullable().optional(),
});

export const companyMembershipSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  legal_name: z.string(),
  trade_name: z.string().nullable(),
  gstin: z.string().nullable(),
  role: z.string().optional(),
  permissions: z.array(z.string()).optional(),
});

export const authLoginResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
  last_login_at: z.string().nullable().optional(),
  user: userProfileSchema,
  companies: z.array(companyMembershipSchema),
});

export const authMeResponseSchema = z.object({
  user: userProfileSchema,
  companies: z.array(companyMembershipSchema),
});
