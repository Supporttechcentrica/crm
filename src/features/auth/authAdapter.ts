import { env } from "../../config/env";
import { abortInFlightRequests, apiRequest } from "../../shared/api/httpClient";
import { clearAllCompanyCaches } from "../../shared/api/companyCache";
import {
  authLoginResponseSchema,
  authMeResponseSchema,
  type AuthMeResponse,
  type CompanyMembership,
  type UserProfile,
} from "../../shared/api/authSchemas.mjs";
import { SessionStorageAdapter } from "../session/sessionStore";

function authEndpoint(path: string): string {
  const base = env.VITE_API_BASE_URL.replace(/\/+$/, "");
  return `${base}/${path}`;
}

export interface AuthResult {
  token: string;
  expiresAt?: string | null;
  user: UserProfile;
  companies: CompanyMembership[];
}

export interface AuthAdapter {
  login(email: string, password: string): Promise<AuthResult>;
  me(): Promise<AuthMeResponse>;
  logout(): Promise<void>;
  changePassword(
    currentPassword: string,
    password: string,
    passwordConfirmation: string,
  ): Promise<void>;
  acceptInvitation(
    token: string,
    password: string,
    passwordConfirmation: string,
  ): Promise<void>;
}

export class RealAuthAdapter implements AuthAdapter {
  async login(email: string, password: string): Promise<AuthResult> {
    const response = authLoginResponseSchema.parse(
      await apiRequest<unknown>(authEndpoint("auth/login"), {
        method: "POST",
        scope: "public",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );

    return {
      token: response.access_token,
      ...(response.expires_at !== undefined
        ? { expiresAt: response.expires_at }
        : {}),
      user: response.user,
      companies: response.companies,
    };
  }

  async me(): Promise<AuthMeResponse> {
    return authMeResponseSchema.parse(
      await apiRequest<unknown>(authEndpoint("auth/me")),
    );
  }

  async logout(): Promise<void> {
    try {
      await apiRequest<void>(authEndpoint("auth/logout"), {
        method: "POST",
      });
    } finally {
      new SessionStorageAdapter().clearSession();
      clearAllCompanyCaches();
      abortInFlightRequests();
    }
  }

  async changePassword(
    currentPassword: string,
    password: string,
    passwordConfirmation: string,
  ): Promise<void> {
    await apiRequest<unknown>(authEndpoint("auth/password/change"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_password: currentPassword,
        password,
        password_confirmation: passwordConfirmation,
      }),
    });
  }

  async acceptInvitation(
    token: string,
    password: string,
    passwordConfirmation: string,
  ): Promise<void> {
    await apiRequest<unknown>(authEndpoint("auth/invitations/accept"), {
      method: "POST",
      scope: "public",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        password,
        password_confirmation: passwordConfirmation,
      }),
    });
  }
}

export function createAuthAdapter(): AuthAdapter {
  return new RealAuthAdapter();
}
