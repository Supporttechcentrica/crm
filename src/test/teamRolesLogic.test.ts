import { describe, expect, it } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  groupRolePermissions,
  retrySeconds,
  searchRoles,
  teamErrorText,
} from "../features/admin/teamRolesLogic";
import type { TeamRole } from "../features/admin/teamRolesDataSource";

const roles: TeamRole[] = [
  {
    id: "admin",
    name: "Admin",
    guard_name: "web",
    permissions: [
      { id: "party-view", name: "party.view" },
      { id: "sales-manage", name: "sales.manage" },
      { id: "sales-view", name: "sales.view" },
    ],
  },
  {
    id: "viewer",
    name: "Viewer",
    guard_name: "web",
    permissions: [{ id: "other", name: "audit" }],
  },
];

describe("team and role logic", () => {
  it("groups permissions by their prefix and keeps plain group labels", () => {
    expect(groupRolePermissions(roles[0]!.permissions)).toEqual([
      { name: "party", permissions: ["party.view"] },
      { name: "sales", permissions: ["sales.manage", "sales.view"] },
    ]);
    expect(groupRolePermissions(roles[1]!.permissions)).toEqual([
      { name: "other", permissions: ["audit"] },
    ]);
  });

  it.each([
    ["role name", "admin", ["admin"]],
    ["permission", "sales.manage", ["admin"]],
    ["guard name", "web", ["admin", "viewer"]],
    ["no match", "missing", []],
    ["blank query", " ", ["admin", "viewer"]],
  ])("searches by %s without changing role grants", (_label, query, ids) => {
    expect(searchRoles(roles, query).map((role) => role.id)).toEqual(ids);
  });

  it("shows a request id and retry delay only when the API supplies them", () => {
    const throttled = new ApiError({
      status: 429,
      message: "Slow down.",
      requestId: "request-123",
      retryAfterSeconds: 15,
    });
    expect(teamErrorText(throttled)).toBe("Slow down. Request ID: request-123");
    expect(retrySeconds(throttled)).toBe(15);
    expect(
      teamErrorText(new ApiError({ status: 403, message: "Denied." })),
    ).toBe("Denied.");
    expect(teamErrorText(new Error("Local failure."))).toBe("Local failure.");
    expect(retrySeconds(new ApiError({ status: 429 }))).toBe(1);
    expect(retrySeconds(new ApiError({ status: 403 }))).toBe(0);
    expect(teamErrorText("unexpected")).toBe(
      "The request could not be completed.",
    );
  });
});
