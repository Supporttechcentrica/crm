import type { Permission } from "../../shared/permissions";
import { DashboardSummaryView } from "../shell/DashboardSummaryView";

type Props = {
  companyId: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
};

export function ExecutiveDashboardPage(props: Props) {
  return <DashboardSummaryView {...props} view="executive" />;
}
