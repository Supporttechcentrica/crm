import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getDashboardTopCustomers,
  type DashboardTopCustomersFilters,
  type DashboardTopCustomersResponse,
} from "./dashboardSummaryDataSource";

type TopCustomersResult = {
  key: string;
  data?: DashboardTopCustomersResponse;
  error?: string;
} | null;

export function useTopCustomers(
  companyId: string,
  filters: DashboardTopCustomersFilters,
  enabled: boolean,
) {
  const key = JSON.stringify([companyId, filters]);
  const [result, setResult] = useState<TopCustomersResult>(null);
  const currentResult = result?.key === key ? result : null;

  useEffect(() => {
    if (!enabled || !companyId) return undefined;
    const controller = new AbortController();
    void getDashboardTopCustomers(companyId, filters, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key,
            error: getApiErrorMessage(
              error,
              "Top customers could not be loaded.",
            ),
          });
        }
      });
    return () => controller.abort();
  }, [companyId, enabled, filters, key]);

  return {
    data: currentResult?.data,
    error: currentResult?.error,
    loading: enabled && Boolean(companyId) && currentResult === null,
  };
}
