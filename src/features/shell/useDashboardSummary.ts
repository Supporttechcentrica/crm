import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getDashboardSummary,
  type DashboardSummary,
  type DashboardSummaryFilters,
} from "./dashboardSummaryDataSource";

type SummaryResult = {
  key: string;
  companyId: string;
  data?: DashboardSummary;
  error?: string;
  lastGood?: DashboardSummary;
  initialData?: DashboardSummary;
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
        if (!controller.signal.aborted) {
          setResult((previous) => {
            const sameCompany = previous?.companyId === companyId;
            return {
              key: requestKey,
              companyId,
              data,
              lastGood: data,
              initialData: sameCompany ? (previous.initialData ?? data) : data,
            };
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult((previous) => {
            const sameCompany = previous?.companyId === companyId;
            return {
              key: requestKey,
              companyId,
              error: getApiErrorMessage(
                error,
                "The dashboard summary could not be loaded.",
              ),
              lastGood: sameCompany
                ? (previous.data ?? previous.lastGood)
                : undefined,
              initialData: sameCompany ? previous.initialData : undefined,
            };
          });
        }
      });
    return () => controller.abort();
  }, [companyId, enabled, filters, requestKey]);

  return {
    data: currentResult?.data,
    error: currentResult?.error,
    lastGood:
      result?.companyId === companyId
        ? (result.data ?? result.lastGood)
        : undefined,
    initialData:
      result?.companyId === companyId ? result.initialData : undefined,
    loading: enabled && Boolean(companyId) && currentResult === null,
    retry: () => setReload((value) => value + 1),
  };
}
