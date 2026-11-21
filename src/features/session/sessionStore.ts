import { abortInFlightRequests } from "../../shared/api/httpClient";

export type SessionState =
  "booting" | "anonymous" | "authenticated" | "idle_warning" | "ended";
export type SessionReason =
  "logout" | "idle" | "absolute_limit" | "unauthorized" | "forbidden_company";

export interface SessionSnapshot {
  state: SessionState;
  reason?: SessionReason;
}

export class SessionStorageAdapter {
  private readonly tokenKey = "finance-crm:token";
  private readonly companyKey = "finance-crm:company";
  private readonly expiresAtKey = "finance-crm:expires-at";

  getToken(): string | null {
    return sessionStorage.getItem(this.tokenKey);
  }

  setToken(token: string): void {
    sessionStorage.setItem(this.tokenKey, token);
  }

  setSelectedCompany(companyId: string): void {
    sessionStorage.setItem(this.companyKey, companyId);
  }

  getSelectedCompany(): string | null {
    return sessionStorage.getItem(this.companyKey);
  }

  getExpiresAt(): string | null {
    return sessionStorage.getItem(this.expiresAtKey);
  }

  setExpiresAt(expiresAt: string | null): void {
    if (expiresAt) {
      sessionStorage.setItem(this.expiresAtKey, expiresAt);
    } else {
      sessionStorage.removeItem(this.expiresAtKey);
    }
  }

  clearSession(): void {
    sessionStorage.removeItem(this.tokenKey);
    sessionStorage.removeItem(this.companyKey);
    sessionStorage.removeItem(this.expiresAtKey);
  }
}

export function transitionSessionState(
  _state: SessionState,
  nextState: SessionState,
  reason?: SessionReason,
): SessionSnapshot {
  if (nextState === "ended") {
    return { state: "ended", reason };
  }

  return { state: nextState, reason };
}

export const DEFAULT_SESSION_TIMEOUT_MINUTES = 29;
export const DEFAULT_IDLE_WARNING_MINUTES = 25;
export const DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS = 12;

export function getSessionDeadline(
  lastActivityAt: number,
  timeoutMinutes = DEFAULT_SESSION_TIMEOUT_MINUTES,
): number {
  return lastActivityAt + timeoutMinutes * 60 * 1000;
}

export function shouldWarnBeforeIdle(
  lastActivityAt: number,
  now: number,
  timeoutMinutes = DEFAULT_SESSION_TIMEOUT_MINUTES,
): boolean {
  const deadline = getSessionDeadline(lastActivityAt, timeoutMinutes);
  return now >= deadline - 60 * 1000 && now < deadline;
}

export function hasReachedAbsoluteLimit(
  signedInAt: number,
  now: number,
  maxHours = DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS,
): boolean {
  return now - signedInAt >= maxHours * 60 * 60 * 1000;
}

export class SessionStore {
  private readonly storage: SessionStorageAdapter;
  private readonly clearCompanyCache: () => void;
  private readonly onChange: (snapshot: SessionSnapshot) => void;
  private snapshot: SessionSnapshot = { state: "anonymous" };
  private signedInAt = 0;
  private absoluteExpiresAt: number | undefined;
  private lastActivityAt = 0;
  private idleTimeoutMinutes = DEFAULT_SESSION_TIMEOUT_MINUTES;
  private absoluteLimitHours = DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS;
  private warningTimer: ReturnType<typeof setTimeout> | undefined;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly inFlight = new Set<AbortController>();

  constructor(
    storage: SessionStorageAdapter,
    clearCompanyCache: () => void,
    onChange: (snapshot: SessionSnapshot) => void = () => {},
  ) {
    this.storage = storage;
    this.clearCompanyCache = clearCompanyCache;
    this.onChange = onChange;
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }

  start(
    signedInAt = Date.now(),
    idleTimeoutMinutes = DEFAULT_SESSION_TIMEOUT_MINUTES,
    absoluteLimitHours = DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS,
    expiresAt?: string | null,
  ): void {
    this.signedInAt = signedInAt;
    const parsedExpiresAt = expiresAt ? Date.parse(expiresAt) : Number.NaN;
    this.absoluteExpiresAt = Number.isFinite(parsedExpiresAt)
      ? parsedExpiresAt
      : undefined;
    this.lastActivityAt = signedInAt;
    this.idleTimeoutMinutes = idleTimeoutMinutes;
    this.absoluteLimitHours = absoluteLimitHours;
    this.setSnapshot({ state: "authenticated" });
    this.schedule(Date.now());
  }

  recordActivity(now = Date.now()): void {
    if (
      this.snapshot.state !== "authenticated" &&
      this.snapshot.state !== "idle_warning"
    ) {
      return;
    }
    this.lastActivityAt = now;
    this.setSnapshot({ state: "authenticated" });
    this.schedule(now);
  }

  trackRequest(controller: AbortController): () => void {
    this.inFlight.add(controller);
    return () => this.inFlight.delete(controller);
  }

  logout(reason: SessionReason = "logout"): void {
    if (this.snapshot.state === "ended") {
      return;
    }
    this.clearTimers();
    this.setSnapshot(
      transitionSessionState(this.snapshot.state, "ended", reason),
    );
    this.cleanup();
  }

  stop(): void {
    this.clearTimers();
  }

  private schedule(now: number): void {
    this.clearTimers();
    const idleDeadline = getSessionDeadline(
      this.lastActivityAt,
      this.idleTimeoutMinutes,
    );
    const absoluteDeadline =
      this.absoluteExpiresAt ??
      this.signedInAt + this.absoluteLimitHours * 60 * 60 * 1000;
    const deadline = Math.min(idleDeadline, absoluteDeadline);
    const reason: SessionReason =
      absoluteDeadline <= idleDeadline ? "absolute_limit" : "idle";
    const warningAt =
      this.signedInAt &&
      this.idleTimeoutMinutes === DEFAULT_SESSION_TIMEOUT_MINUTES
        ? this.lastActivityAt + DEFAULT_IDLE_WARNING_MINUTES * 60 * 1000
        : idleDeadline - 60 * 1000;

    if (deadline <= now) {
      this.logout(reason);
      return;
    }

    if (warningAt > now && warningAt < deadline) {
      this.warningTimer = setTimeout(() => {
        this.setSnapshot({ state: "idle_warning" });
      }, warningAt - now);
    } else if (now >= warningAt && now < deadline && reason === "idle") {
      this.setSnapshot({ state: "idle_warning" });
    }

    this.expiryTimer = setTimeout(
      () => this.logout(reason),
      Math.max(0, deadline - now),
    );
  }

  private clearTimers(): void {
    if (this.warningTimer !== undefined) clearTimeout(this.warningTimer);
    if (this.expiryTimer !== undefined) clearTimeout(this.expiryTimer);
    this.warningTimer = undefined;
    this.expiryTimer = undefined;
  }

  private setSnapshot(snapshot: SessionSnapshot): void {
    this.snapshot = snapshot;
    this.onChange(snapshot);
  }

  private cleanup(): void {
    this.storage.clearSession();
    this.clearCompanyCache();
    for (const controller of this.inFlight) controller.abort();
    this.inFlight.clear();
    abortInFlightRequests();
  }
}
