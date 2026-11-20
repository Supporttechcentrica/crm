import { z } from "zod";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  last_login_at?: string | null;
}

export interface CompanyMembership {
  id: string;
  legal_name: string;
  trade_name: string | null;
  gstin: string | null;
  role?: string;
  permissions?: string[];
}

export interface AuthLoginResponse {
  access_token: string;
  expires_at?: string | null;
  last_login_at?: string | null;
  user: UserProfile;
  companies: CompanyMembership[];
}

export interface AuthMeResponse {
  user: UserProfile;
  companies: CompanyMembership[];
}

export const userProfileSchema: z.ZodType<UserProfile>;
export const companyMembershipSchema: z.ZodType<CompanyMembership>;
export const authLoginResponseSchema: z.ZodType<AuthLoginResponse>;
export const authMeResponseSchema: z.ZodType<AuthMeResponse>;
