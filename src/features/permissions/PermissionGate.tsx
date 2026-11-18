import type { ReactNode } from "react";
import type { Permission } from "../../shared/permissions";

interface PermissionGateProps {
  permissions: Permission[];
  children: ReactNode;
  required?: Permission;
  anyOf?: Permission[];
  allOf?: Permission[];
}

export function PermissionGate({
  permissions,
  required,
  anyOf,
  allOf,
  children,
}: PermissionGateProps) {
  if (permissions.length === 0) {
    return (
      <div className="notice-box" role="alert">
        Permissions are not available from the server yet. Please contact your
        organization owner.
      </div>
    );
  }

  const allowed =
    (required !== undefined && permissions.includes(required)) ||
    (anyOf !== undefined &&
      anyOf.some((permission) => permissions.includes(permission))) ||
    (allOf !== undefined &&
      allOf.length > 0 &&
      allOf.every((permission) => permissions.includes(permission)));

  if (!allowed) {
    return (
      <div className="notice-box" role="alert">
        You do not have access to this feature.
      </div>
    );
  }

  return <>{children}</>;
}
