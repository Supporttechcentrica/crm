import type { Permission } from "../../shared/permissions";
import { InsightsPage } from "../insights/InsightsPage";

type Props = {
  companyId: string;
  companyName?: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
};

export function ExecutiveDashboardPage(props: Props) {
  return <InsightsPage {...props} />;
}
