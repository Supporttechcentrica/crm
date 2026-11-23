import { ApiError } from "../../shared/api/httpClient";
import type { TeamRole } from "./teamRolesDataSource";

export type PermissionGroup = { name: string; permissions: string[] };

export function groupRolePermissions(
  permissions: TeamRole["permissions"],
): PermissionGroup[] {
  const groups = new Map<string, string[]>();
  for (const permission of permissions) {
    const separator = permission.name.indexOf(".");
    const group = separator > 0 ? permission.name.slice(0, separator) : "other";
    const names = groups.get(group) ?? [];
    names.push(permission.name);
    groups.set(group, names);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, names]) => ({
      name,
      permissions: names.sort((left, right) => left.localeCompare(right)),
    }));
}

export function searchRoles(roles: TeamRole[], search: string): TeamRole[] {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return roles;
  return roles.filter((role) =>
    [role.name, role.guard_name, ...role.permissions.map(({ name }) => name)]
      .join(" ")
      .toLocaleLowerCase()
      .includes(query),
  );
}

export function teamErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

export function retrySeconds(error: unknown): number {
  return error instanceof ApiError && error.status === 429
    ? (error.retryAfterSeconds ?? 1)
    : 0;
}
