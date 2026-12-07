import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activityMarkerKey,
  latestActivityTimestamp,
  toActivityNotificationItems,
  unreadCount,
  type ActivityNotificationItem,
} from "./recentActivityNotifications";
import { useRecentActivity } from "./useRecentActivity";

type MarkerState = {
  key: string;
  value: string | null;
};

function readMarker(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useActivityNotifications(
  userId: string,
  companyId: string,
  enabled: boolean,
) {
  const request = useRecentActivity(companyId, enabled);
  const storageKey = useMemo(
    () => (userId && companyId ? activityMarkerKey(userId, companyId) : ""),
    [companyId, userId],
  );
  const items = useMemo(
    () => toActivityNotificationItems(request.data),
    [request.data],
  );
  const [marker, setMarker] = useState<MarkerState>(() => ({
    key: storageKey,
    value: readMarker(storageKey),
  }));
  const baseline = useRef<string | null>(null);
  const lastSeen =
    marker.key === storageKey
      ? (marker.value ?? baseline.current)
      : null;
  const unread = useMemo(
    () => unreadCount(items, lastSeen),
    [items, lastSeen],
  );

  useEffect(() => {
    if (!enabled || !storageKey) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      const value = readMarker(storageKey);
      baseline.current = value;
      setMarker({ key: storageKey, value });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [enabled, storageKey]);

  useEffect(() => {
    if (
      !enabled ||
      !storageKey ||
      request.loading ||
      request.error ||
      marker.key !== storageKey ||
      marker.value !== null ||
      baseline.current !== null
    ) {
      return;
    }
    const latest = latestActivityTimestamp(items) ?? new Date().toISOString();
    baseline.current = latest;
    try {
      window.localStorage.setItem(storageKey, latest);
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
  }, [
    enabled,
    items,
    marker,
    request.error,
    request.loading,
    storageKey,
  ]);

  const markSeen = useCallback(
    (displayedItems: readonly ActivityNotificationItem[]) => {
      const latest = latestActivityTimestamp(displayedItems);
      if (!storageKey || !latest) return;
      const nextSeen =
        lastSeen && Date.parse(lastSeen) > Date.parse(latest)
          ? lastSeen
          : latest;
      try {
        window.localStorage.setItem(storageKey, nextSeen);
      } catch {
        // Storage can be unavailable in restricted browser contexts.
      }
      baseline.current = nextSeen;
      setMarker({ key: storageKey, value: nextSeen });
    },
    [lastSeen, storageKey],
  );

  return {
    items,
    unread,
    loading: request.loading,
    error: request.error,
    refetch: request.refetch,
    markSeen,
  };
}
