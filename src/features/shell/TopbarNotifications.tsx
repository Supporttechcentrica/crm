import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import type { ActivityNotificationItem } from "./recentActivityNotifications";
import { useActivityNotifications } from "./useActivityNotifications";

type Props = {
  items: ActivityNotificationItem[];
  unread: number;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onMarkSeen: (items: readonly ActivityNotificationItem[]) => void;
};

function relativeTime(timestamp: string): string {
  const time = Date.parse(timestamp);
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatFinanceDateTime(timestamp) ?? timestamp;
}

function NotificationPanel({
  items,
  unread,
  loading,
  error,
  onRetry,
  onMarkSeen,
}: Props) {
  const [open, setOpen] = useState(false);
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const previousUnread = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const panelId = useId();
  const displayedItems = useMemo(() => items.slice(0, 10), [items]);

  useEffect(() => {
    if (loading) return;
    if (previousUnread.current === null) {
      previousUnread.current = unread;
      return;
    }
    if (previousUnread.current !== unread) {
      setAnnouncement(
        unread === 0
          ? "All notifications read"
          : `${unread} unread ${unread === 1 ? "notification" : "notifications"}`,
      );
      previousUnread.current = unread;
    }
  }, [loading, unread]);

  const closePanel = useCallback(
    (restoreFocus = true) => {
      onMarkSeen(displayedItems);
      setOpen(false);
      setFocusOnOpen(false);
      if (restoreFocus) buttonRef.current?.focus();
    },
    [displayedItems, onMarkSeen],
  );

  useEffect(() => {
    if (!open) return;
    if (focusOnOpen) panelRef.current?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        closePanel();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closePanel();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [closePanel, focusOnOpen, open]);

  const accessibleName =
    unread > 0 ? `Notifications, ${unread} unread` : "Notifications";

  return (
    <div
      className="topbar-notifications"
      ref={rootRef}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch") return;
        if (!open) {
          setFocusOnOpen(false);
          setOpen(true);
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return;
        if (open) closePanel(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="topbar-icon-button topbar-notifications-button"
        aria-label={accessibleName}
        aria-expanded={open}
        aria-controls={panelId}
        title={accessibleName}
        onClick={() => {
          if (open) {
            closePanel();
          } else {
            setFocusOnOpen(true);
            setOpen(true);
          }
        }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unread > 0 ? (
          <span className="topbar-notifications-badge" aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      <section
        ref={panelRef}
        className="topbar-notifications-panel"
        id={panelId}
        aria-labelledby={`${panelId}-title`}
        hidden={!open}
        tabIndex={-1}
      >
        <header className="topbar-notifications-header">
          <div>
            <h2 id={`${panelId}-title`}>Recent activity</h2>
            <p>Updates for this company</p>
          </div>
        </header>
        {loading ? (
          <p className="topbar-notifications-state" role="status">
            Loading activity
          </p>
        ) : error ? (
          <div className="topbar-notifications-state">
            <p role="alert">{error}</p>
            <button
              type="button"
              className="topbar-notifications-retry"
              onClick={onRetry}
            >
              Retry
            </button>
          </div>
        ) : displayedItems.length === 0 ? (
          <p className="topbar-notifications-state" role="status">
            No recent activity
          </p>
        ) : (
          <ol className="topbar-notifications-list">
            {displayedItems.map((item) => {
              const absoluteTime =
                formatFinanceDateTime(item.timestamp) ?? item.timestamp;
              const relative = relativeTime(item.timestamp);
              return (
                <li key={item.id}>
                  <article>
                    <div className="topbar-notifications-copy">
                      {item.linkTo ? (
                        <Link
                          to={item.linkTo}
                          onClick={() => closePanel(false)}
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <strong>{item.title}</strong>
                      )}
                      <p>{item.description}</p>
                    </div>
                    <time
                      dateTime={item.timestamp}
                      title={absoluteTime}
                      aria-label={`${relative} (${absoluteTime})`}
                    >
                      {relative}
                    </time>
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </div>
  );
}

export function TopbarNotifications({
  userId,
  companyId,
}: {
  userId: string;
  companyId: string;
}) {
  const activity = useActivityNotifications(userId, companyId, true);
  return (
    <NotificationPanel
      items={activity.items}
      unread={activity.unread}
      loading={activity.loading}
      error={activity.error}
      onRetry={activity.refetch}
      onMarkSeen={activity.markSeen}
    />
  );
}
