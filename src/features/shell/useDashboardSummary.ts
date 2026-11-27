import { useEffect, useState } from "react";
import {
  getDashboardSummary,
  type DashboardSummary,
  type DashboardSummaryFilters,
} from "./dashboardSummaryDataSource";

type SummaryResult = {
  key: string;
  data?: DashboardSummary;
  error?: string;
};

export function useDashboardSummary(
  companyId: string,
  filters: DashboardSummaryFilters,
  enabled: boolean,
) {
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([companyId, filters, reload]);
  const [result, setResult] = useState<SummaryResult | null>(null);
  const currentResult = result?.key === requestKey ? result : null;

  useEffect(() => {
    if (!enabled || !companyId) return undefined;
    const controller = new AbortController();
    void getDashboardSummary(companyId, filters, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key: requestKey, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            error:
              error instanceof Error
                ? error.message
                : "The dashboard summary could not be loaded.",
          });
        }
      });
    return () => controller.abort();
  }, [companyId, enabled, filters, requestKey]);

  return {
    data: currentResult?.data,
    error: currentResult?.error,
    loading: enabled && Boolean(companyId) && currentResult === null,
    retry: () => setReload((value) => value + 1),
  };
}
