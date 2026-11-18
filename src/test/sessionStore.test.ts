import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS,
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  getSessionDeadline,
  hasReachedAbsoluteLimit,
  SessionStorageAdapter,
  SessionStore,
  shouldWarnBeforeIdle,
  transitionSessionState,
} from "../features/session/sessionStore";

describe("session timeout helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it("computes an idle deadline based on the last user activity timestamp", () => {
    const now = Date.now();
    expect(getSessionDeadline(now, DEFAULT_SESSION_TIMEOUT_MINUTES)).toBe(
      now + DEFAULT_SESSION_TIMEOUT_MINUTES * 60 * 1000,
    );
  });

  it("warns once the idle timeout is near and before the deadline hits", () => {
    const lastActivity = 1_700_000_000_000;
    const now =
      lastActivity +
      DEFAULT_SESSION_TIMEOUT_MINUTES * 60 * 1000 -
      60 * 1000 +
      1;

    expect(
      shouldWarnBeforeIdle(lastActivity, now, DEFAULT_SESSION_TIMEOUT_MINUTES),
    ).toBe(true);
    expect(
      shouldWarnBeforeIdle(
        lastActivity,
        lastActivity + DEFAULT_SESSION_TIMEOUT_MINUTES * 60 * 1000,
        DEFAULT_SESSION_TIMEOUT_MINUTES,
      ),
    ).toBe(false);
  });

  it("enforces an absolute session limit", () => {
    const signedInAt = Date.now();
    const now =
      signedInAt + DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS * 60 * 60 * 1000 + 1;

    expect(
      hasReachedAbsoluteLimit(
        signedInAt,
        now,
        DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS,
      ),
    ).toBe(true);
  });

  it("uses the server expiry as the absolute session deadline when provided", () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const store = new SessionStore(new SessionStorageAdapter(), vi.fn());
    store.start(now, 60, 12, new Date(now + 5 * 60_000).toISOString());

    vi.advanceTimersByTime(5 * 60_000 - 1);
    expect(store.getSnapshot()).toEqual({ state: "authenticated" });
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toEqual({
      state: "ended",
      reason: "absolute_limit",
    });
  });

  it("ends immediately when the server expiry has already passed", () => {
    const now = 1_700_000_000_000;
    const storage = new SessionStorageAdapter();
    storage.setToken("token");
    const store = new SessionStore(storage, vi.fn());

    store.start(now, 60, 12, new Date(now - 1).toISOString());

    expect(store.getSnapshot()).toEqual({
      state: "ended",
      reason: "absolute_limit",
    });
    expect(storage.getToken()).toBeNull();
  });

  it("transitions to an idle warning and expires the session", () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const store = new SessionStore(new SessionStorageAdapter(), vi.fn());
    store.start(now, 2, 1);
    vi.advanceTimersByTime(60_000);
    expect(store.getSnapshot()).toEqual({ state: "idle_warning" });
    vi.advanceTimersByTime(60_000);
    expect(store.getSnapshot()).toEqual({ state: "ended", reason: "idle" });
  });

  it("records activity, resets the warning deadline, and enforces absolute expiry", () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const store = new SessionStore(new SessionStorageAdapter(), vi.fn());
    store.start(now, 2, 1 / 60);
    vi.advanceTimersByTime(30_000);
    store.recordActivity(Date.now());
    expect(store.getSnapshot()).toEqual({ state: "authenticated" });
    vi.advanceTimersByTime(30_000);
    expect(store.getSnapshot()).toEqual({
      state: "ended",
      reason: "absolute_limit",
    });
  });

  it("logout clears session storage, company cache, and in-flight requests", () => {
    const clearCache = vi.fn();
    const storage = new SessionStorageAdapter();
    storage.setToken("token");
    storage.setSelectedCompany("C-101");
    storage.setExpiresAt("2026-11-17T10:00:00Z");
    const controller = new AbortController();
    const store = new SessionStore(storage, clearCache);
    store.trackRequest(controller);

    store.logout();

    expect(store.getSnapshot()).toEqual({ state: "ended", reason: "logout" });
    expect(storage.getToken()).toBeNull();
    expect(storage.getSelectedCompany()).toBeNull();
    expect(storage.getExpiresAt()).toBeNull();
    expect(clearCache).toHaveBeenCalledOnce();
    expect(controller.signal.aborted).toBe(true);
  });

  it("supports anonymous, authenticated, and ended state transitions", () => {
    expect(transitionSessionState("anonymous", "authenticated")).toEqual({
      state: "authenticated",
    });
    expect(
      transitionSessionState("authenticated", "ended", "unauthorized"),
    ).toEqual({
      state: "ended",
      reason: "unauthorized",
    });
  });

  it("does not refresh activity outside an active session and makes logout idempotent", () => {
    const clearCache = vi.fn();
    const store = new SessionStore(new SessionStorageAdapter(), clearCache);
    store.recordActivity(123);
    store.logout("unauthorized");
    store.recordActivity(456);
    store.logout("idle");
    expect(store.getSnapshot()).toEqual({
      state: "ended",
      reason: "unauthorized",
    });
    expect(clearCache).toHaveBeenCalledOnce();
  });

  it("warns immediately near idle expiry but not when the absolute limit wins", () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const idleStore = new SessionStore(new SessionStorageAdapter(), vi.fn());
    idleStore.start(now - 60_000, 2, 1);
    expect(idleStore.getSnapshot()).toEqual({ state: "idle_warning" });
    idleStore.stop();

    const absoluteStore = new SessionStore(
      new SessionStorageAdapter(),
      vi.fn(),
    );
    absoluteStore.start(now, 2, 1 / 120);
    vi.advanceTimersByTime(30_000);
    expect(absoluteStore.getSnapshot()).toEqual({
      state: "ended",
      reason: "absolute_limit",
    });
  });
});
