import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  activityMarkerKey,
  latestActivityTimestamp,
  toActivityNotificationItems,
  unreadCount,
  type ActivityNotificationItem,
} from "./recentActivityNotifications";
import { useRecentActivity } from "./useRecentActivity";

const markerUpdatedEvent = "finance-crm:activity-marker-updated";
const markerCache = new Map<string, string>();

function readMarker(key: string): string | null {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key) ?? markerCache.get(key) ?? null;
  } catch {
    return markerCache.get(key) ?? null;
  }
}

function writeMarker(key: string, value: string): void {
  if (!key) return;
  markerCache.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep an in-memory marker when storage is unavailable.
  }
  window.dispatchEvent(new Event(markerUpdatedEvent));
}

function subscribeToMarker(key: string, onStoreChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    if (event.key === null) {
      markerCache.clear();
    } else {
      const value = readMarker(key);
      if (value === null) markerCache.delete(key);
      else markerCache.set(key, value);
    }
    onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(markerUpdatedEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(markerUpdatedEvent, onStoreChange);
  };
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
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeToMarker(storageKey, onStoreChange),
    [storageKey],
  );
  const getSnapshot = useCallback(() => readMarker(storageKey), [storageKey]);
  const lastSeen = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const unread = useMemo(() => unreadCount(items, lastSeen), [items, lastSeen]);

  useEffect(() => {
    if (
      !enabled ||
      !storageKey ||
      request.loading ||
      request.error ||
      lastSeen !== null
    ) {
      return;
    }

    const latest = latestActivityTimestamp(items) ?? new Date().toISOString();
    writeMarker(storageKey, latest);
  }, [enabled, items, lastSeen, request.error, request.loading, storageKey]);

  const markSeen = useCallback(
    (displayedItems: readonly ActivityNotificationItem[]) => {
      const latest = latestActivityTimestamp(displayedItems);
      if (!storageKey || !latest) return;
      const nextSeen =
        lastSeen && Date.parse(lastSeen) > Date.parse(latest)
          ? lastSeen
          : latest;
      writeMarker(storageKey, nextSeen);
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
