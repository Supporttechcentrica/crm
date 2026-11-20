import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PermissionGate } from "../features/permissions/PermissionGate";
import {
  can,
  MockPermissionSource,
  ServerPermissionSource,
} from "../shared/permissions";

describe("permission access", () => {
  it("allows a required permission", () => {
    render(
      <PermissionGate permissions={["audit.view"]} required="audit.view">
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByText("Protected content")).toBeVisible();
  });

  it("allows any-of when at least one grant is present", () => {
    render(
      <PermissionGate
        permissions={["sales.view"]}
        anyOf={["sales.view", "purchase.view"]}
      >
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByText("Protected content")).toBeVisible();
  });

  it("denies any-of when no grants match", () => {
    render(
      <PermissionGate
        permissions={["company.view"]}
        anyOf={["sales.view", "purchase.view"]}
      >
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You do not have access to this feature.",
    );
  });

  it("requires all all-of permissions", () => {
    const { rerender } = render(
      <PermissionGate
        permissions={["sales.view"]}
        allOf={["sales.view", "sales.manage"]}
      >
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByRole("alert")).toBeVisible();
    rerender(
      <PermissionGate
        permissions={["sales.view", "sales.manage"]}
        allOf={["sales.view", "sales.manage"]}
      >
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByText("Protected content")).toBeVisible();
  });

  it("fails closed when grants are unavailable", () => {
    render(
      <PermissionGate permissions={[]} required="audit.view">
        Protected content
      </PermissionGate>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Permissions are not available",
    );
  });

  it("checks a grant and returns company-specific mock grants", async () => {
    expect(can("audit.view", ["audit.view"])).toBe(true);
    expect(can("audit.view", ["company.view"])).toBe(false);
    const source = new MockPermissionSource();
    await expect(
      source.getEffectivePermissions("C-101"),
    ).resolves.toMatchObject({
      status: "ready",
      permissions: expect.arrayContaining(["members.manage"]),
    });
    await expect(
      source.getEffectivePermissions("C-1001"),
    ).resolves.toMatchObject({
      status: "ready",
      permissions: expect.not.arrayContaining(["members.manage"]),
    });
    await expect(
      new ServerPermissionSource().getEffectivePermissions("C-1001"),
    ).resolves.toEqual({ status: "unavailable", permissions: [] });
  });

  it("uses validated permissions only from the selected company membership", async () => {
    const source = new ServerPermissionSource();
    const companies = [
      {
        id: "C-1001",
        legal_name: "Company One",
        trade_name: null,
        gstin: null,
        role: "admin",
        permissions: ["members.view", "sales.view"],
      },
      {
        id: "C-1002",
        legal_name: "Company Two",
        trade_name: null,
        gstin: null,
        role: "viewer",
        permissions: ["audit.view"],
      },
    ];

    await expect(
      source.getEffectivePermissions("C-1001", companies),
    ).resolves.toEqual({
      status: "ready",
      permissions: ["members.view", "sales.view"],
    });
    await expect(
      source.getEffectivePermissions("C-1002", companies),
    ).resolves.toEqual({ status: "ready", permissions: ["audit.view"] });
    await expect(
      source.getEffectivePermissions("C-UNKNOWN", companies),
    ).resolves.toEqual({ status: "unavailable", permissions: [] });
  });

  it("fails closed for missing or unrecognized company permission data", async () => {
    const source = new ServerPermissionSource();
    const baseCompany = {
      id: "C-1001",
      legal_name: "Company One",
      trade_name: null,
      gstin: null,
    };

    await expect(
      source.getEffectivePermissions("C-1001", [baseCompany]),
    ).resolves.toEqual({ status: "unavailable", permissions: [] });
    await expect(
      source.getEffectivePermissions("C-1001", [
        { ...baseCompany, role: "admin" },
      ]),
    ).resolves.toEqual({ status: "unavailable", permissions: [] });
    await expect(
      source.getEffectivePermissions("C-1001", [
        { ...baseCompany, permissions: ["unknown.permission"] },
      ]),
    ).resolves.toEqual({ status: "unavailable", permissions: [] });
  });
});
