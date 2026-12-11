import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getTdsTcsInsights,
  type TdsTcsInsights,
} from "./insightsTdsTcsDataSource";

export type TdsTcsInsightsState =
  | { status: "loading" }
  | { status: "loaded"; data: TdsTcsInsights }
  | { status: "error"; message: string };

type StoredResult = {
  key: string;
  state: Exclude<TdsTcsInsightsState, { status: "loading" }>;
} | null;

export function useInsightsTdsTcs(
  companyId: string,
  fromDate: string,
  toDate: string,
  revision: string,
  enabled: boolean,
): TdsTcsInsightsState | null {
  const key =
    enabled && companyId && fromDate && toDate
      ? JSON.stringify([companyId, fromDate, toDate, revision])
      : null;
  const [result, setResult] = useState<StoredResult>(null);
  const current = key && result?.key === key ? result.state : null;

  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    void getTdsTcsInsights(companyId, fromDate, toDate, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({ key, state: { status: "loaded", data } });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key,
            state: {
              status: "error",
              message: getApiErrorMessage(
                error,
                "TDS/TCS insight figures could not be loaded.",
              ),
            },
          });
        }
      });

    return () => controller.abort();
  }, [companyId, enabled, fromDate, key, toDate]);

  return key ? (current ?? { status: "loading" }) : null;
}
