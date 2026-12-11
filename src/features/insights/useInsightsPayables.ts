import { useCallback, useEffect, useRef, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getOutstandingPayablesPage,
  getVendorJournalHistory,
  type OutstandingPayable,
  type VendorJournalGroup,
} from "./insightsPayablesDataSource";

export type OutstandingPayablesState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "loaded";
      data: OutstandingPayable[];
      nextCursor: string | null;
      loadingMore: boolean;
      loadMoreError?: string;
    };

export type InsightsOutstandingPayables = {
  state: OutstandingPayablesState;
  loadMore: () => Promise<void>;
  retry: () => void;
};

type StoredOutstanding = {
  key: string;
  state: OutstandingPayablesState;
} | null;

export function useInsightsOutstandingPayables(
  companyId: string,
  asOfDate: string,
  revision: string,
  enabled: boolean,
): InsightsOutstandingPayables | null {
  const [attempt, setAttempt] = useState(0);
  const key =
    enabled && companyId && asOfDate
      ? JSON.stringify([companyId, asOfDate, revision, attempt])
      : null;
  const [stored, setStored] = useState<StoredOutstanding>(null);
  const requestController = useRef<AbortController | null>(null);
  const state =
    key && stored?.key === key
      ? stored.state
      : key
        ? { status: "loading" as const }
        : null;

  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    requestController.current = controller;
    void getOutstandingPayablesPage(
      companyId,
      asOfDate,
      undefined,
      controller.signal,
    )
      .then((page) => {
        if (!controller.signal.aborted) {
          setStored({
            key,
            state: {
              status: "loaded",
              data: page.data,
              nextCursor: page.nextCursor,
              loadingMore: false,
            },
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStored({
            key,
            state: {
              status: "error",
              message: getApiErrorMessage(
                error,
                "Payable bill details could not be loaded.",
              ),
            },
          });
        }
      });

    return () => {
      controller.abort();
      if (requestController.current === controller) {
        requestController.current = null;
      }
    };
  }, [asOfDate, attempt, companyId, key]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const loadMore = useCallback(async () => {
    const current =
      key && stored?.key === key && stored.state.status === "loaded"
        ? stored.state
        : null;
    const controller = requestController.current;
    if (
      !key ||
      !current ||
      !current.nextCursor ||
      current.loadingMore ||
      !controller
    ) {
      return;
    }

    setStored({
      key,
      state: { ...current, loadingMore: true, loadMoreError: undefined },
    });
    try {
      const page = await getOutstandingPayablesPage(
        companyId,
        asOfDate,
        current.nextCursor,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setStored((previous) => {
        if (previous?.key !== key || previous.state.status !== "loaded") {
          return previous;
        }
        return {
          key,
          state: {
            ...previous.state,
            data: [...previous.state.data, ...page.data],
            nextCursor: page.nextCursor,
            loadingMore: false,
            loadMoreError: undefined,
          },
        };
      });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      setStored((previous) => {
        if (previous?.key !== key || previous.state.status !== "loaded") {
          return previous;
        }
        return {
          key,
          state: {
            ...previous.state,
            loadingMore: false,
            loadMoreError: getApiErrorMessage(
              error,
              "More payable bill details could not be loaded.",
            ),
          },
        };
      });
    }
  }, [asOfDate, companyId, key, stored]);

  return key
    ? { state: state ?? { status: "loading" as const }, loadMore, retry }
    : null;
}

export type VendorJournalHistoryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; data: VendorJournalGroup[] };

export type InsightsVendorJournalHistory = {
  state: VendorJournalHistoryState;
  retry: () => void;
};

type StoredVendorJvs = { key: string; state: VendorJournalHistoryState } | null;

export function useInsightsVendorJournalHistory(
  companyId: string,
  revision: string,
  enabled: boolean,
): InsightsVendorJournalHistory | null {
  const [attempt, setAttempt] = useState(0);
  const key =
    enabled && companyId
      ? JSON.stringify([companyId, revision, attempt])
      : null;
  const [stored, setStored] = useState<StoredVendorJvs>(null);
  const state =
    key && stored?.key === key
      ? stored.state
      : key
        ? { status: "loading" as const }
        : null;

  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    void getVendorJournalHistory(companyId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setStored({ key, state: { status: "loaded", data } });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStored({
            key,
            state: {
              status: "error",
              message: getApiErrorMessage(
                error,
                "Vendor journal vouchers could not be loaded.",
              ),
            },
          });
        }
      });

    return () => controller.abort();
  }, [attempt, companyId, key]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return key ? { state: state ?? { status: "loading" as const }, retry } : null;
}
