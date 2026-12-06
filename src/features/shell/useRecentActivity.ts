import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getRecentActivity,
  type DashboardRecentActivityEvent,
} from "./dashboardSummaryDataSource";

type RecentActivityResult = {
  key: string;
  data?: DashboardRecentActivityEvent[];
  error?: string;
};

export function useRecentActivity(companyId: string, enabled: boolean) {
  const requestKey = `${companyId}:${enabled}`;
  const [result, setResult] = useState<RecentActivityResult | null>(null);
  const currentResult = result?.key === requestKey ? result : null;

  useEffect(() => {
    if (!enabled || !companyId) return undefined;
    const controller = new AbortController();
    void getRecentActivity(companyId, 10, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, data: response.data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            error: getApiErrorMessage(
              error,
              "Recent activity could not be loaded.",
            ),
          });
        }
      });
    return () => controller.abort();
  }, [companyId, enabled, requestKey]);

  return {
    data: currentResult?.data ?? [],
    error: currentResult?.error,
    loading: enabled && Boolean(companyId) && currentResult === null,
  };
}
