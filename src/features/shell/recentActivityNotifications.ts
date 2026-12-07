import type { DashboardRecentActivityEvent } from "./dashboardSummaryDataSource";

export type ActivityNotificationItem = {
  id: string;
  type: string;
  title: string;
  description: string;
  timestamp: string;
  linkTo?: string;
};

function activityText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["display_name", "name", "label", "reference", "number"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return String(candidate);
    }
  }
  return undefined;
}

function timestampOf(event: DashboardRecentActivityEvent): string | undefined {
  const timestamp =
    event.timestamp ?? event.event_at ?? event.occurred_at ?? undefined;
  return timestamp && Number.isFinite(Date.parse(timestamp))
    ? timestamp
    : undefined;
}

function linkToEvent(event: DashboardRecentActivityEvent): string | undefined {
  if (
    typeof event.entity !== "object" ||
    event.entity === null ||
    Array.isArray(event.entity)
  ) {
    return undefined;
  }
  const entity = event.entity as Record<string, unknown>;
  const id = entity.id;
  if (
    entity.type !== "invoice" ||
    (typeof id !== "string" && typeof id !== "number")
  ) {
    return undefined;
  }
  return `/invoices/${encodeURIComponent(String(id))}`;
}

export function toActivityNotificationItems(
  events: readonly DashboardRecentActivityEvent[],
): ActivityNotificationItem[] {
  const items: ActivityNotificationItem[] = [];
  events.forEach((event, index) => {
    const timestamp = timestampOf(event);
    if (!timestamp) return;

    const type =
      activityText(event.type) ??
      activityText(event.event_type) ??
      activityText(event.source_type) ??
      "activity";
    const title =
      activityText(event.title) ??
      activityText(event.label) ??
      activityText(event.action) ??
      "Activity updated";
    const description =
      activityText(event.description) ?? type.replace(/[_-]+/g, " ");
    const id =
      event.id === undefined
        ? `${type}-${timestamp}-${index}`
        : String(event.id);
    const linkTo = linkToEvent(event);

    items.push({
      id,
      type,
      title,
      description,
      timestamp,
      ...(linkTo ? { linkTo } : {}),
    });
  });
  return items
    .sort(
      (left, right) =>
        Date.parse(right.timestamp) - Date.parse(left.timestamp),
    )
    .slice(0, 10);
}

export function unreadCount(
  items: readonly Pick<ActivityNotificationItem, "timestamp">[],
  lastSeen: string | null,
): number {
  if (!lastSeen) return 0;
  const lastSeenTime = Date.parse(lastSeen);
  if (!Number.isFinite(lastSeenTime)) return 0;
  return items.filter((item) => {
    const itemTime = Date.parse(item.timestamp);
    return Number.isFinite(itemTime) && itemTime > lastSeenTime;
  }).length;
}

export function latestActivityTimestamp(
  items: readonly Pick<ActivityNotificationItem, "timestamp">[],
): string | null {
  return (
    items.reduce<string | null>((latest, item) => {
      const itemTime = Date.parse(item.timestamp);
      if (!Number.isFinite(itemTime)) return latest;
      return !latest || itemTime > Date.parse(latest) ? item.timestamp : latest;
    }, null) ?? null
  );
}

export function activityMarkerKey(userId: string, companyId: string): string {
  return `finance-crm:activity:last-seen:${encodeURIComponent(userId)}:${encodeURIComponent(companyId)}`;
}

export function clearActivityMarkersForUser(userId: string): void {
  if (!userId) return;
  const prefix = `finance-crm:activity:last-seen:${encodeURIComponent(userId)}:`;
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(prefix)) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
}
