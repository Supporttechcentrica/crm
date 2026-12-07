import { z } from "zod";
import type { CompanyMembership } from "./api/authSchemas.mjs";

const permissionValues = [
  "company.view",
  "company.manage",
  "members.view",
  "members.manage",
  "branch.view",
  "branch.manage",
  "financial_year.view",
  "financial_year.manage",
  "master.view",
  "master.manage",
  "audit.view",
  "party.view",
  "party.manage",
  "product.view",
  "product.manage",
  "price_list.view",
  "price_list.manage",
  "warehouse.view",
  "warehouse.manage",
  "opening_stock.view",
  "opening_stock.manage",
  "inventory.view",
  "inventory.manage",
  "accounting.view",
  "accounting.manage",
  "accounting.report.view",
  "accounting.period.manage",
  "sales.view",
  "sales.manage",
  "output.view",
  "output.manage",
  "sales.manage",
  "purchase.view",
  "purchase.manage",
  "payment.view",
  "payment.manage",
  "payment.release",
  "payment.reminder.manage",
  "approval.view",
  "approval.review",
  "compliance.view",
  "compliance.manage",
  "output.view",
  "output.manage",
  "data_exchange.view",
  "data_exchange.manage",
  "members.view",
  "members.manage",
] as const;

const permissionArraySchema = z.array(z.string());
const knownPermissions = new Set<string>(permissionValues);

export type Permission = (typeof permissionValues)[number];

export interface PermissionSource {
  getEffectivePermissions(
    companyId: string,
    companies?: CompanyMembership[],
  ): Promise<{ status: "ready" | "unavailable"; permissions: Permission[] }>;
}

export class MockPermissionSource implements PermissionSource {
  async getEffectivePermissions(
    companyId: string,
    _companies?: CompanyMembership[],
  ): Promise<{ status: "ready"; permissions: Permission[] }> {
    void companyId;
    void _companies;
    return {
      status: "ready" as const,
      permissions: [
        "company.view",
        "company.manage",
        "financial_year.view",
        "financial_year.manage",
        "sales.view",
        "sales.manage",
        "purchase.view",
        "payment.view",
        "payment.manage",
        "accounting.view",
        "accounting.report.view",
        "audit.view",
        "party.view",
        "party.manage",
        "product.view",
        "product.manage",
        "master.view",
        "master.manage",
        "data_exchange.view",
        "data_exchange.manage",
        ...(companyId === "C-101" ? ["members.view", "members.manage"] : []),
      ] as Permission[],
    };
  }
}

export class ServerPermissionSource implements PermissionSource {
  async getEffectivePermissions(
    companyId: string,
    companies: CompanyMembership[] = [],
  ): Promise<
    | {
        status: "unavailable";
        permissions: Permission[];
      }
    | {
        status: "ready";
        permissions: Permission[];
      }
  > {
    const membership = companies.find((company) => company.id === companyId);
    if (!membership?.permissions) {
      return { status: "unavailable", permissions: [] };
    }

    const parsedPermissions = permissionArraySchema.safeParse(
      membership.permissions,
    );
    if (!parsedPermissions.success) {
      return { status: "unavailable", permissions: [] };
    }

    const unknownPermissions = parsedPermissions.data.filter(
      (permission) => !knownPermissions.has(permission),
    );
    if (import.meta.env.DEV && unknownPermissions.length > 0) {
      console.warn("Ignoring unknown server permissions.", unknownPermissions);
    }

    return {
      status: "ready",
      permissions: parsedPermissions.data.filter(
        (permission): permission is Permission =>
          knownPermissions.has(permission),
      ),
    };
  }
}

export function can(
  permission: Permission,
  permissions: Permission[],
): boolean {
  return permissions.includes(permission);
}
