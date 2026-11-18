export type Permission =
  | "company.view"
  | "company.manage"
  | "members.view"
  | "members.manage"
  | "branch.view"
  | "branch.manage"
  | "financial_year.view"
  | "financial_year.manage"
  | "master.view"
  | "master.manage"
  | "audit.view"
  | "party.view"
  | "party.manage"
  | "product.view"
  | "product.manage"
  | "price_list.view"
  | "price_list.manage"
  | "warehouse.view"
  | "warehouse.manage"
  | "opening_stock.view"
  | "opening_stock.manage"
  | "accounting.view"
  | "accounting.manage"
  | "accounting.report.view"
  | "accounting.period.manage"
  | "sales.view"
  | "sales.manage"
  | "purchase.view"
  | "purchase.manage"
  | "payment.view"
  | "payment.manage"
  | "payment.reminder.manage"
  | "compliance.view"
  | "compliance.manage"
  | "output.view"
  | "output.manage"
  | "data_exchange.view"
  | "data_exchange.manage";

export interface PermissionSource {
  getEffectivePermissions(
    companyId: string,
  ): Promise<{ status: "ready" | "unavailable"; permissions: Permission[] }>;
}

export class MockPermissionSource implements PermissionSource {
  async getEffectivePermissions(
    companyId: string,
  ): Promise<{ status: "ready"; permissions: Permission[] }> {
    return {
      status: "ready" as const,
      permissions: [
        "company.view",
        "company.manage",
        "sales.view",
        "purchase.view",
        "payment.view",
        "accounting.view",
        "audit.view",
        ...(companyId === "C-101" ? ["members.view", "members.manage"] : []),
      ] as Permission[],
    };
  }
}

export class ServerPermissionSource implements PermissionSource {
  async getEffectivePermissions(_companyId: string): Promise<{
    status: "unavailable";
    permissions: Permission[];
  }> {
    void _companyId;
    return {
      status: "unavailable" as const,
      permissions: [],
    };
  }
}

export function can(
  permission: Permission,
  permissions: Permission[],
): boolean {
  return permissions.includes(permission);
}
