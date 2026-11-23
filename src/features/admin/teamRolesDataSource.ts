import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const memberSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  email: z.string().email(),
  role: z.string(),
});

const memberPageSchema = z.object({
  data: z.array(memberSchema),
  current_page: z.number().int().positive().optional(),
  last_page: z.number().int().positive().optional(),
  per_page: z.number().int().positive().optional(),
  total: z.number().int().nonnegative().optional(),
});

const rolePermissionSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
});

const roleSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  guard_name: z.string(),
  permissions: z.array(rolePermissionSchema),
});

const dataEnvelopeSchema = z.object({ data: z.unknown() });

export type TeamMember = z.infer<typeof memberSchema>;
export type TeamRole = z.infer<typeof roleSchema>;
export type MemberPage = {
  data: TeamMember[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};
export type ManagedRole = "admin" | "accountant" | "viewer";
export type MemberInvitation = {
  name: string;
  email: string;
  role: ManagedRole;
};

export interface TeamRolesDataSource {
  listMembers(
    companyId: string,
    params: { page: number; per_page: number },
    signal?: AbortSignal,
  ): Promise<MemberPage>;
  listRoles(companyId: string, signal?: AbortSignal): Promise<TeamRole[]>;
  addMember(
    companyId: string,
    input: { email: string; role: ManagedRole },
    signal?: AbortSignal,
  ): Promise<void>;
  inviteMember(
    companyId: string,
    input: MemberInvitation,
    signal?: AbortSignal,
  ): Promise<void>;
  changeRole(
    companyId: string,
    userId: string,
    role: ManagedRole,
    signal?: AbortSignal,
  ): Promise<void>;
  removeMember(
    companyId: string,
    userId: string,
    signal?: AbortSignal,
  ): Promise<void>;
  resetPassword(
    companyId: string,
    userId: string,
    signal?: AbortSignal,
  ): Promise<void>;
}

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned malformed team or role data.",
  });
}

function normalizeMemberPage(value: unknown): MemberPage {
  const parsedPage = memberPageSchema.safeParse(value);
  if (parsedPage.success) {
    const page = parsedPage.data;
    return {
      data: page.data,
      current_page: page.current_page ?? 1,
      last_page: page.last_page ?? 1,
      per_page: page.per_page ?? page.data.length,
      total: page.total ?? page.data.length,
    };
  }

  const parsedRows = z.array(memberSchema).safeParse(value);
  if (parsedRows.success) {
    return {
      data: parsedRows.data,
      current_page: 1,
      last_page: 1,
      per_page: parsedRows.data.length,
      total: parsedRows.data.length,
    };
  }

  const envelope = dataEnvelopeSchema.safeParse(value);
  if (envelope.success && envelope.data.data !== value) {
    return normalizeMemberPage(envelope.data.data);
  }
  throw contractError();
}

function normalizeRoles(value: unknown): TeamRole[] {
  const direct = z.array(roleSchema).safeParse(value);
  if (direct.success) return direct.data;
  const envelope = z.object({ data: z.array(roleSchema) }).safeParse(value);
  if (envelope.success) return envelope.data.data;
  throw contractError();
}

export class RealTeamRolesDataSource implements TeamRolesDataSource {
  async listMembers(
    companyId: string,
    params: { page: number; per_page: number },
    signal?: AbortSignal,
  ): Promise<MemberPage> {
    const search = new URLSearchParams({
      page: String(params.page),
      per_page: String(params.per_page),
    });
    const response = await apiRequest<unknown>(
      `/api/v1/members?${search.toString()}`,
      { scope: "company", companyId, signal },
    );
    return normalizeMemberPage(response);
  }

  async listRoles(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<TeamRole[]> {
    const response = await apiRequest<unknown>("/api/v1/roles", {
      scope: "company",
      companyId,
      signal,
    });
    return normalizeRoles(response);
  }

  async addMember(
    companyId: string,
    input: { email: string; role: ManagedRole },
    signal?: AbortSignal,
  ): Promise<void> {
    await apiRequest<unknown>("/api/v1/members", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  }

  async inviteMember(
    companyId: string,
    input: MemberInvitation,
    signal?: AbortSignal,
  ): Promise<void> {
    await apiRequest<unknown>("/api/v1/members/invitations", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  }

  async changeRole(
    companyId: string,
    userId: string,
    role: ManagedRole,
    signal?: AbortSignal,
  ): Promise<void> {
    await apiRequest<unknown>(`/api/v1/members/${encodeURIComponent(userId)}`, {
      scope: "company",
      companyId,
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
      signal,
    });
  }

  async removeMember(
    companyId: string,
    userId: string,
    signal?: AbortSignal,
  ): Promise<void> {
    await apiRequest<unknown>(`/api/v1/members/${encodeURIComponent(userId)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
      signal,
    });
  }

  async resetPassword(
    companyId: string,
    userId: string,
    signal?: AbortSignal,
  ): Promise<void> {
    await apiRequest<unknown>(
      `/api/v1/members/${encodeURIComponent(userId)}/password/reset`,
      { scope: "company", companyId, method: "POST", signal },
    );
  }
}

export function isTeamRolesMockMode(): boolean {
  return !import.meta.env.PROD && import.meta.env.VITE_USE_MOCK_API === "true";
}

export async function getTeamRolesDataSource(): Promise<TeamRolesDataSource> {
  if (!import.meta.env.DEV || !isTeamRolesMockMode()) {
    return new RealTeamRolesDataSource();
  }
  const modulePath = ["./teamRoles", "Mock", "DataSource"].join("");
  const module = await import(/* @vite-ignore */ modulePath);
  return new module.MockTeamRolesDataSource();
}
