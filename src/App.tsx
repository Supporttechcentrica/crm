import {
  lazy,
  Suspense,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { createAuthAdapter } from "./features/auth/authAdapter";
import type {
  CompanyMembership,
  UserProfile,
} from "./shared/api/authSchemas.mjs";
import { CompanySwitcher } from "./features/company/companySwitcher";
import { PermissionGate } from "./features/permissions/PermissionGate";
import {
  SessionStorageAdapter,
  SessionStore,
  type SessionSnapshot,
} from "./features/session/sessionStore";
import {
  CompanyScopedCache,
  clearAllCompanyCaches,
  switchAllCompanyCaches,
} from "./shared/api/companyCache";
import {
  abortInFlightRequests,
  AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
} from "./shared/api/httpClient";
import { AppShell, DashboardPage } from "./features/shell/AppShell";
import { clearActivityMarkersForUser } from "./features/shell/recentActivityNotifications";
import { ApiErrorBanner } from "./features/system/SystemScreens";
import {
  MockPermissionSource,
  ServerPermissionSource,
  type Permission,
} from "./shared/permissions";
import { ApiError } from "./shared/api/httpClient";
import { resolveReturnTo } from "./shared/lib/returnTo";
import { ThemeControl } from "./shared/ThemeControl";
import { PasswordChangePage } from "./features/auth/PasswordChangePage";
import type { CompanyProfile } from "./features/admin/companySettingsDataSource";
import { getApiErrorMessage } from "./shared/lib/userMessages";
const PartyListPage = lazy(() =>
  import("./features/masters/PartyPages").then((module) => ({
    default: module.PartyListPage,
  })),
);
const CompanySettingsPage = lazy(() =>
  import("./features/admin/CompanySettingsPage").then((module) => ({
    default: module.CompanySettingsPage,
  })),
);
const PartyFormPage = lazy(() =>
  import("./features/masters/PartyPages").then((module) => ({
    default: module.PartyFormPage,
  })),
);
const PartyDetailPage = lazy(() =>
  import("./features/masters/PartyPages").then((module) => ({
    default: module.PartyDetailPage,
  })),
);
const ReferenceDataPage = lazy(() =>
  import("./features/masters/ReferenceDataPage").then((module) => ({
    default: module.ReferenceDataPage,
  })),
);
const DataExchangePage = lazy(
  () => import("./features/masters/DataExchangePage"),
);
const InvitationAcceptancePage = lazy(() =>
  import("./features/auth/InvitationAcceptancePage").then((module) => ({
    default: module.InvitationAcceptancePage,
  })),
);
const TeamPage = lazy(() =>
  import("./features/admin/TeamRolesPage").then((module) => ({
    default: module.TeamPage,
  })),
);
const FinancialYearsPage = lazy(() =>
  import("./features/admin/FinancialYearsPage").then((module) => ({
    default: module.FinancialYearsPage,
  })),
);
const accountingPreviewEnabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_ENABLE_ACCOUNTING_PREVIEW === "true";
const AccountingPage = accountingPreviewEnabled
  ? lazy(() =>
      import("./features/accounting/AccountingPages").then((module) => ({
        default: module.AccountingPage,
      })),
    )
  : null;
const SalesListPage = lazy(() =>
  import("./features/sales/SalesPages").then((module) => ({
    default: module.SalesListPage,
  })),
);
const SalesDetailPage = lazy(() =>
  import("./features/sales/SalesPages").then((module) => ({
    default: module.SalesDetailPage,
  })),
);
const SalesBuilderPage = lazy(() =>
  import("./features/sales/SalesPages").then((module) => ({
    default: module.SalesBuilderPage,
  })),
);
const ReceiptsListPage = lazy(() =>
  import("./features/payments/ReceiptsPages").then((module) => ({
    default: module.ReceiptsListPage,
  })),
);
const ReceiptFormPage = lazy(() =>
  import("./features/payments/ReceiptsPages").then((module) => ({
    default: module.ReceiptFormPage,
  })),
);
const ReceiptDetailPage = lazy(() =>
  import("./features/payments/ReceiptsPages").then((module) => ({
    default: module.ReceiptDetailPage,
  })),
);
const JournalListPage = lazy(() =>
  import("./features/accounting/JournalPages").then((module) => ({
    default: module.JournalListPage,
  })),
);
const JournalFormPage = lazy(() =>
  import("./features/accounting/JournalPages").then((module) => ({
    default: module.JournalFormPage,
  })),
);
const JournalDetailPage = lazy(() =>
  import("./features/accounting/JournalPages").then((module) => ({
    default: module.JournalDetailPage,
  })),
);

function LegacyInvoiceRouteRedirect() {
  const location = useLocation();
  const suffix = location.pathname.replace(/^\/prototypes\/invoices/, "");
  return (
    <Navigate
      to={`/invoices${suffix}${location.search}${location.hash}`}
      replace
    />
  );
}

function LegacySalesDocumentsRedirect() {
  const location = useLocation();
  const suffix = location.pathname.replace(/^\/sales\/documents/, "");
  return (
    <Navigate
      to={`/invoices${suffix}${location.search}${location.hash}`}
      replace
    />
  );
}

function LegacyPartiesRedirect() {
  const location = useLocation();
  return (
    <Navigate
      to={`/masters/customers${location.search}${location.hash}`}
      replace
    />
  );
}

const ExecutiveDashboardPage = lazy(() =>
  import("./features/prototypes/ExecutivePage").then((module) => ({
    default: module.ExecutiveDashboardPage,
  })),
);
const DesignPage = import.meta.env.DEV
  ? lazy(() =>
      import("./features/design/DesignPage").then((module) => ({
        default: module.DesignPage,
      })),
    )
  : null;

function RouteLoading({ title }: { title?: string } = {}) {
  return (
    <>
      {title ? <h1 tabIndex={-1}>{title}</h1> : null}
      <div role="status" aria-busy="true">
        Loading page…
      </div>
    </>
  );
}

function Normal404Page() {
  useEffect(() => {
    document.title = "Page not found | Centrica One";
  }, []);
  return (
    <section className="empty-state" role="alert">
      <h2 tabIndex={-1}>Page not found</h2>
      <p>This route is not available in the production application.</p>
    </section>
  );
}

const storage = new SessionStorageAdapter();
const authAdapter = createAuthAdapter();

function getPermissionSource() {
  return import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? new MockPermissionSource()
    : new ServerPermissionSource();
}

function LoginScreen({
  onLogin,
  notice,
}: {
  onLogin: (email: string, password: string) => Promise<void>;
  notice?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = window.setInterval(
      () => setRetrySeconds((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [retrySeconds]);

  useEffect(() => {
    document.title = "Sign in | Centrica One";
    headingRef.current?.focus();
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setApiError(null);

    try {
      await onLogin(email, password);
    } catch (caught: unknown) {
      if (caught instanceof ApiError) {
        if (caught.status === 429) {
          setError("Request limit reached");
          setRetrySeconds(caught.retryAfterSeconds ?? 60);
        } else if (caught.status === 401) {
          const message = "Email or password is incorrect.";
          setError(
            caught.requestId &&
              !message.includes(`Request ID: ${caught.requestId}`)
              ? `${message} Request ID: ${caught.requestId}`
              : message,
          );
        } else if (caught.kind === "timeout" || caught.status === 0) {
          setError(
            caught.kind === "timeout"
              ? "The request took too long. Please try again."
              : "We couldn't connect to the service. Check your connection and try again.",
          );
        } else if (caught.status >= 500) {
          setError(
            "Sign-in is temporarily unavailable. Please try again shortly.",
          );
        } else {
          const message = getApiErrorMessage(caught);
          setError(
            caught.requestId &&
              !message.includes(`Request ID: ${caught.requestId}`)
              ? `${message} Request ID: ${caught.requestId}`
              : message,
          );
        }
        setApiError(
          caught.kind === "network" || caught.kind === "timeout"
            ? caught
            : null,
        );
      } else {
        setError("Email or password is incorrect.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-theme-control">
        <ThemeControl compact />
      </div>
      <section className="login-panel" aria-labelledby="signin-title">
        <div className="brand-block">
          <img
            className="brand-logo"
            src="/centrica-one-logo.png"
            alt="Centrica One — Smart Billing. Smarter Finance."
          />
        </div>
        <h1 id="signin-title" ref={headingRef} tabIndex={-1}>
          Sign in
        </h1>
        <p className="muted">Sign in to your finance workspace.</p>
        {notice ? (
          <div role="status" className="error-box">
            {notice}
          </div>
        ) : null}

        <form ref={formRef} onSubmit={handleSubmit} className="login-form">
          {error ? (
            <div className="error-box" role="alert" aria-live="polite">
              {error}
            </div>
          ) : null}
          {apiError ? (
            <ApiErrorBanner
              error={apiError}
              onRetry={() => formRef.current?.requestSubmit()}
            />
          ) : null}
          {retrySeconds > 0 ? (
            <p role="timer" aria-live="polite">
              Retry in {retrySeconds} seconds
            </p>
          ) : null}

          <label>
            <span>Email</span>
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label>
            <span>Password</span>
            <div className="password-wrap">
              <input
                type={passwordVisible ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="inline-toggle"
                onClick={() => setPasswordVisible((current) => !current)}
              >
                {passwordVisible ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          <button
            type="submit"
            className="primary-button"
            disabled={busy || retrySeconds > 0}
          >
            {busy ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              "Continue"
            )}
          </button>
        </form>

        <div className="login-footer">
          <span>Authorised users only. Activity is logged.</span>
          <span>Contact your administrator to reset your password.</span>
        </div>
      </section>
    </main>
  );
}

function AuditPage() {
  return (
    <section className="panel">
      <h2>Recent audit activity</h2>
      <p>Audit events are not connected in this workspace.</p>
    </section>
  );
}

function MembersPage() {
  return (
    <section className="panel">
      <h2>Membership overview</h2>
      <p>Membership details are available to authorized company users.</p>
    </section>
  );
}

function ProtectedShell({
  userName,
  userId,
  userEmail,
  lastLoginAt,
  expiresAt,
  companyId,
  onLogout,
  companyOptions,
  onCompanyChange,
  permissions,
  notice,
  profileError,
  onRetryProfile,
  permissionsUnavailable,
  onRetryPermissions,
  showPermissionRetry,
  onChangePassword,
}: {
  userName: string;
  userId?: string;
  userEmail?: string;
  lastLoginAt?: string | null;
  expiresAt?: string | null;
  companyId: string;
  onLogout: () => void;
  companyOptions: {
    id: string;
    label: string;
    gstin?: string | null;
  }[];
  onCompanyChange: (companyId: string) => void;
  permissions: Permission[];
  notice?: string;
  profileError: ApiError | null;
  onRetryProfile: () => void;
  permissionsUnavailable: boolean;
  onRetryPermissions: () => void;
  showPermissionRetry: boolean;
  onChangePassword: () => void;
}) {
  return (
    <AppShell
      userName={userName}
      userId={userId}
      userEmail={userEmail}
      lastLoginAt={lastLoginAt}
      expiresAt={expiresAt}
      onLogout={onLogout}
      onChangePassword={onChangePassword}
      permissions={permissions}
      activeCompanyId={companyId}
      companies={companyOptions.map((company) => ({
        id: company.id,
        name: company.label,
        gstin: company.gstin ?? undefined,
      }))}
      onCompanyChange={onCompanyChange}
      companySwitcher={
        <CompanySwitcher
          options={companyOptions}
          value={companyId}
          onChange={onCompanyChange}
        />
      }
    >
      {profileError ? (
        <ApiErrorBanner error={profileError} onRetry={onRetryProfile} />
      ) : null}
      {notice ? (
        <div role="alert" className="error-box">
          {notice}
        </div>
      ) : null}
      {showPermissionRetry && permissionsUnavailable ? (
        <div className="permission-retry">
          <p>
            Controls remain hidden until permissions are available from the
            server.
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={onRetryPermissions}
          >
            Retry permissions
          </button>
        </div>
      ) : null}
      <Outlet context={{ permissions }} />
    </AppShell>
  );
}

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [companies, setCompanies] = useState<CompanyMembership[]>([]);
  const [companyId, setCompanyId] = useState(
    () => storage.getSelectedCompany() ?? "",
  );
  const companyOptions = useMemo(
    () =>
      companies.map((company) => ({
        id: company.id,
        label: company.trade_name ?? company.legal_name,
        gstin: company.gstin,
      })),
    [companies],
  );
  const selectedCompanyNames = useMemo(() => {
    const selected = companies.find((company) => company.id === companyId);
    return selected
      ? [selected.legal_name, selected.trade_name ?? ""].filter(Boolean)
      : [];
  }, [companies, companyId]);
  const [authNotice, setAuthNotice] = useState("");
  const [profileError, setProfileError] = useState<ApiError | null>(null);
  const [profileRetryCount, setProfileRetryCount] = useState(0);
  const [authState, setAuthState] = useState<"anonymous" | "authenticated">(
    () => (storage.getToken() ? "authenticated" : "anonymous"),
  );
  const [profileReady, setProfileReady] = useState(() => !storage.getToken());
  const handleCompanyUpdated = (company: CompanyProfile) => {
    setCompanies((current) =>
      current.map((membership) =>
        membership.id === companyId
          ? {
              ...membership,
              legal_name: company.legal_name,
              trade_name: company.trade_name ?? null,
              gstin: company.gstin ?? null,
            }
          : membership,
      ),
    );
  };
  const [companyCache] = useState(() => new CompanyScopedCache(companyId));
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [passwordReturnTo, setPasswordReturnTo] = useState("/dashboard");
  const [permissionRetryCount, setPermissionRetryCount] = useState(0);
  const [permissionResolution, setPermissionResolution] = useState<{
    companyId: string;
    companies: CompanyMembership[];
    retryCount: number;
    status: "ready" | "unavailable";
  } | null>(null);
  const permissionState =
    permissionResolution?.companyId === companyId &&
    permissionResolution.companies === companies &&
    permissionResolution.retryCount === permissionRetryCount
      ? permissionResolution.status
      : "loading";
  const effectivePermissions = permissionState === "ready" ? permissions : [];
  const companyRole =
    companies.find((company) => company.id === companyId)?.role ?? null;
  const [sessionSnapshot, setSessionSnapshot] = useState<SessionSnapshot>({
    state: "anonymous",
  });
  const [sessionStore] = useState(
    () =>
      new SessionStore(
        storage,
        () => {
          companyCache.clear();
          clearAllCompanyCaches();
        },
        (snapshot) => {
          setSessionSnapshot(snapshot);
          if (snapshot.state === "ended") {
            abortInFlightRequests();
            if (
              snapshot.reason === "unauthorized" ||
              snapshot.reason === "idle" ||
              snapshot.reason === "absolute_limit"
            ) {
              setAuthNotice("Your session has ended. Sign in again.");
            }
            const destination = resolveReturnTo(
              null,
              `${window.location.pathname}${window.location.search}${window.location.hash}`,
              window.location.origin,
            );
            navigate(`/login?returnTo=${encodeURIComponent(destination)}`, {
              replace: true,
            });
            setUser(null);
            setCompanies([]);
            setMustChangePassword(false);
            setCompanyId("");
            setPermissions([]);
            setProfileError(null);
            setProfileReady(true);
            setMustChangePassword(false);
            setAuthState("anonymous");
          }
        },
      ),
  );
  useEffect(() => {
    if (authState !== "authenticated") return undefined;
    const requirePasswordChange = () => {
      if (mustChangePassword) return;
      const currentPath = `${location.pathname}${location.search}${location.hash}`;
      const safeReturnTo =
        location.pathname === "/change-password" ? "/dashboard" : currentPath;
      setPasswordReturnTo(
        resolveReturnTo(null, safeReturnTo, window.location.origin),
      );
      setMustChangePassword(true);
    };
    window.addEventListener(
      AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
      requirePasswordChange,
    );
    return () =>
      window.removeEventListener(
        AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
        requirePasswordChange,
      );
  }, [
    authState,
    location.pathname,
    location.search,
    location.hash,
    mustChangePassword,
  ]);
  useEffect(() => {
    if (authState !== "authenticated") {
      return;
    }

    sessionStore.start(
      Date.now(),
      undefined,
      undefined,
      storage.getExpiresAt(),
    );
    const recordActivity = () => sessionStore.recordActivity();
    window.addEventListener("pointerdown", recordActivity);
    window.addEventListener("keydown", recordActivity);
    window.addEventListener("scroll", recordActivity, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      window.removeEventListener("scroll", recordActivity);
      sessionStore.stop();
    };
  }, [authState, sessionStore]);

  const lastKeepAliveRef = useRef(0);
  useEffect(() => {
    if (authState === "authenticated") {
      lastKeepAliveRef.current = Date.now();
      const keepAlive = () => {
        if (sessionStore.getSnapshot().state !== "authenticated") return;
        const now = Date.now();
        if (now - lastKeepAliveRef.current < 5 * 60 * 1000) return;
        lastKeepAliveRef.current = now;
        void authAdapter.me().catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) {
            sessionStore.logout("unauthorized");
          }
        });
      };
      window.addEventListener("pointerdown", keepAlive);
      window.addEventListener("keydown", keepAlive);
      window.addEventListener("scroll", keepAlive, { passive: true });
      return () => {
        window.removeEventListener("pointerdown", keepAlive);
        window.removeEventListener("keydown", keepAlive);
        window.removeEventListener("scroll", keepAlive);
      };
    }
  }, [authState, sessionStore]);

  useEffect(() => {
    if (authState !== "authenticated") return;
    if (sessionStore.getSnapshot().state !== "authenticated") return;
    const now = Date.now();
    if (lastKeepAliveRef.current === 0) {
      lastKeepAliveRef.current = now;
      return;
    }
    if (now - lastKeepAliveRef.current < 5 * 60 * 1000) return;
    lastKeepAliveRef.current = now;
    void authAdapter.me().catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        sessionStore.logout("unauthorized");
      }
    });
  }, [authState, location.pathname, sessionStore]);

  useEffect(() => {
    if (authState !== "authenticated") {
      return;
    }

    let active = true;
    void authAdapter
      .me()
      .then((profile) => {
        if (!active) {
          return;
        }
        setUser(profile.user);
        setCompanies(profile.companies);
        setMustChangePassword(
          (current) => profile.user.must_change_password === true || current,
        );
        setAuthNotice("");
        setProfileError(null);
        setProfileReady(true);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          sessionStore.logout("unauthorized");
          return;
        }
        if (
          error instanceof ApiError &&
          (error.status === 429 ||
            error.status >= 500 ||
            error.kind === "network" ||
            error.kind === "timeout")
        ) {
          setAuthNotice("");
          setProfileError(error);
        } else {
          setAuthNotice(
            "Unable to refresh your account details from the server.",
          );
        }
        setProfileReady(true);
      });

    return () => {
      active = false;
    };
  }, [authState, profileRetryCount, sessionStore]);

  useEffect(() => {
    if (authState !== "authenticated") {
      return;
    }

    let active = true;
    const requestedCompanyId = companyId;
    void getPermissionSource()
      .getEffectivePermissions(requestedCompanyId, companies)
      .then((result) => {
        if (!active) {
          return;
        }
        const nextPermissions =
          result.status === "ready" ? result.permissions : [];
        if (
          companyCache.set(requestedCompanyId, "permissions", nextPermissions)
        ) {
          setPermissions(nextPermissions);
        }
        setPermissionResolution({
          companyId: requestedCompanyId,
          companies,
          retryCount: permissionRetryCount,
          status: result.status,
        });
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setPermissions([]);
        setPermissionResolution({
          companyId: requestedCompanyId,
          companies,
          retryCount: permissionRetryCount,
          status: "unavailable",
        });
      });

    return () => {
      active = false;
    };
  }, [authState, companyId, companyCache, companies, permissionRetryCount]);

  const handleProfileRetry = () => {
    setAuthNotice("");
    setProfileError(null);
    setProfileReady(false);
    setProfileRetryCount((count) => count + 1);
  };

  const handlePermissionRetry = () => {
    setPermissions([]);
    setPermissionRetryCount((count) => count + 1);
  };

  const activateCompany = (nextCompanyId: string) => {
    storage.setSelectedCompany(nextCompanyId);
    setCompanyId(nextCompanyId);
    abortInFlightRequests();
    switchAllCompanyCaches(nextCompanyId);
    setPermissions([]);
  };
  const handleCompanyChange = (nextCompanyId: string) => {
    activateCompany(nextCompanyId);
  };
  const handleCompanyCreated = async (createdCompanyId: string) => {
    const profile = await authAdapter.me().catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401)
        sessionStore.logout("unauthorized");
      throw error;
    });

    if (!profile.companies.some((company) => company.id === createdCompanyId)) {
      throw new Error(
        "The new company was not returned by the refreshed account profile.",
      );
    }
    setUser(profile.user);
    setCompanies(profile.companies);
    setMustChangePassword(profile.user.must_change_password === true);
    setAuthNotice("");
    setProfileError(null);
    activateCompany(createdCompanyId);
  };

  const handleLogin = async (email: string, password: string) => {
    const destination = resolveReturnTo(
      new URLSearchParams(location.search).get("returnTo"),
      "/dashboard",
      window.location.origin,
    );
    const result = await authAdapter.login(email, password);
    await completeAuthentication(result, destination);
  };

  const completeAuthentication = async (
    result: Awaited<ReturnType<typeof authAdapter.login>>,
    destination: string,
  ) => {
    if (!result.token) {
      throw new Error("The authenticated response did not include a token.");
    }
    const nextCompanyId = result.companies[0]?.id ?? companyId;

    switchAllCompanyCaches(nextCompanyId);
    setUser(result.user);
    setCompanies(result.companies);
    setMustChangePassword(result.user.must_change_password === true);
    setPasswordReturnTo(destination);
    storage.setToken(result.token);
    storage.setSelectedCompany(nextCompanyId);
    storage.setExpiresAt(result.expiresAt ?? null);
    setAuthNotice("");
    setProfileError(null);
    setProfileReady(false);
    setPermissions([]);
    setCompanyId(nextCompanyId);
    setAuthState("authenticated");
    navigate(destination, { replace: true });
  };

  const handleLogout = async () => {
    clearActivityMarkersForUser(user?.id ?? "");
    abortInFlightRequests();
    try {
      await authAdapter.logout();
      setAuthNotice("");
    } catch {
      setAuthNotice(
        "Signed out locally; the server logout could not be confirmed.",
      );
    } finally {
      sessionStore.logout();
      setPermissions([]);
      setMustChangePassword(false);
    }
  };

  const handleChangePassword = async (
    currentPassword: string,
    password: string,
    passwordConfirmation: string,
  ) => {
    await authAdapter.changePassword?.(
      currentPassword,
      password,
      passwordConfirmation,
    );
  };

  const handlePasswordChanged = () => {
    setMustChangePassword(false);
    navigate(
      resolveReturnTo(passwordReturnTo, "/dashboard", window.location.origin),
      { replace: true },
    );
  };

  if (location.pathname === "/accept-invitation") {
    return (
      <Suspense
        fallback={
          <main className="login-page">
            <p role="status">Loading invitation…</p>
          </main>
        }
      >
        <InvitationAcceptancePage
          onAccept={(token, password, confirmation) =>
            authAdapter.acceptInvitation(token, password, confirmation)
          }
        />
      </Suspense>
    );
  }

  if (authState !== "authenticated") {
    if (location.pathname === "/login") {
      return <LoginScreen onLogin={handleLogin} notice={authNotice} />;
    }

    const destination = resolveReturnTo(
      null,
      `${location.pathname}${location.search}${location.hash}`,
      window.location.origin,
    );
    return (
      <Navigate
        to={`/login?returnTo=${encodeURIComponent(destination)}`}
        replace
      />
    );
  }

  if (!profileReady) {
    return (
      <main className="login-page">
        <p role="status">Checking your session…</p>
      </main>
    );
  }

  if (mustChangePassword) {
    if (location.pathname !== "/change-password") {
      return <Navigate to="/change-password" replace />;
    }
    return (
      <PasswordChangePage
        restricted
        onChangePassword={handleChangePassword}
        onSignOut={handleLogout}
        onSuccess={handlePasswordChanged}
      />
    );
  }

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedShell
              userName={user?.name ?? "Account"}
              userId={user?.id}
              userEmail={user?.email}
              lastLoginAt={user?.last_login_at}
              expiresAt={storage.getExpiresAt()}
              companyId={companyId}
              onLogout={handleLogout}
              companyOptions={companyOptions}
              onCompanyChange={handleCompanyChange}
              permissions={effectivePermissions}
              notice={authNotice}
              profileError={profileError}
              onRetryProfile={handleProfileRetry}
              permissionsUnavailable={permissionState === "unavailable"}
              onRetryPermissions={handlePermissionRetry}
              showPermissionRetry={
                location.pathname === "/members" ||
                location.pathname === "/audit" ||
                location.pathname.startsWith("/admin/")
              }
              onChangePassword={() => navigate("/account/password")}
            />
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route
            path="dashboard"
            element={
              <DashboardPage
                key={companyId}
                companyId={companyId}
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                userName={user?.name}
                companyName={
                  companyOptions.find((company) => company.id === companyId)
                    ?.label
                }
              />
            }
          />
          <Route
            path="invoices"
            element={
              <PermissionGate
                title="Invoices"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="sales.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <SalesListPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    role={companyRole}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="invoices/new"
            element={
              <PermissionGate
                title="Create invoice"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                shellHeadingVisible={false}
                required="sales.manage"
              >
                <Suspense fallback={<RouteLoading title="Create invoice" />}>
                  <SalesBuilderPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    role={companyRole}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="invoices/:id/edit"
            element={
              <PermissionGate
                title="Edit invoice"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                shellHeadingVisible={false}
                required="sales.manage"
              >
                <Suspense fallback={<RouteLoading title="Edit invoice" />}>
                  <SalesBuilderPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    role={companyRole}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="invoices/:id"
            element={
              <PermissionGate
                title="Invoice"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="sales.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <SalesDetailPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    role={companyRole}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="sales/documents/*"
            element={<LegacySalesDocumentsRedirect />}
          />
          <Route
            path="prototypes/invoices/*"
            element={<LegacyInvoiceRouteRedirect />}
          />
          <Route
            path="money/receipts"
            element={
              <PermissionGate
                title="Record Payment"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="payment.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <ReceiptsListPage
                    key={companyId}
                    companyId={companyId}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="money/receipts/new"
            element={
              <PermissionGate
                title="Create Receipt"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="payment.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <ReceiptFormPage
                    key={companyId}
                    companyId={companyId}
                    permissions={effectivePermissions}
                    shellPageHeader
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="money/receipts/:id"
            element={
              <PermissionGate
                title="Receipt"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="payment.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <ReceiptDetailPage
                    key={companyId}
                    companyId={companyId}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="accounting/journals"
            element={
              <PermissionGate
                title="Journal vouchers"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="accounting.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <JournalListPage
                    key={companyId}
                    companyId={companyId}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="accounting/journals/new"
            element={
              <PermissionGate
                title="Journal voucher"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="accounting.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <JournalFormPage
                    key={companyId}
                    companyId={companyId}
                    companyNames={selectedCompanyNames}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="accounting/journals/:id/edit"
            element={
              <PermissionGate
                title="Edit journal voucher"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="accounting.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <JournalFormPage
                    key={companyId}
                    companyId={companyId}
                    companyNames={selectedCompanyNames}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="accounting/journals/:id"
            element={
              <PermissionGate
                title="Journal voucher"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="accounting.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <JournalDetailPage
                    key={companyId}
                    companyId={companyId}
                    permissions={effectivePermissions}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="insights"
            element={
              <Suspense fallback={<RouteLoading />}>
                <ExecutiveDashboardPage
                  key={companyId}
                  companyId={companyId}
                  companyName={
                    companyOptions.find((company) => company.id === companyId)
                      ?.label
                  }
                  permissions={effectivePermissions}
                  permissionsAvailable={permissionState === "ready"}
                />
              </Suspense>
            }
          />
          <Route
            path="prototypes/executive"
            element={<Navigate to="/insights" replace />}
          />
          {DesignPage ? (
            <Route
              path="_design"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <DesignPage />
                </Suspense>
              }
            />
          ) : null}
          <Route
            path="masters/customers"
            element={
              <PermissionGate
                title="Customers"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyListPage
                    key="customers"
                    permissions={effectivePermissions}
                    companyId={companyId}
                    partyType="customer"
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/vendors"
            element={
              <PermissionGate
                title="Vendors"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyListPage
                    key="vendors"
                    permissions={effectivePermissions}
                    companyId={companyId}
                    partyType="vendor"
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route path="masters/parties" element={<LegacyPartiesRedirect />} />
          <Route
            path="masters/customers/new"
            element={
              <PermissionGate
                title="New customer"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyFormPage
                    key="new-customer"
                    permissions={effectivePermissions}
                    companyId={companyId}
                    defaultType="customer"
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/vendors/new"
            element={
              <PermissionGate
                title="New vendor"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyFormPage
                    key="new-vendor"
                    permissions={effectivePermissions}
                    companyId={companyId}
                    defaultType="vendor"
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/parties/new"
            element={
              <PermissionGate
                title="New party"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyFormPage
                    permissions={effectivePermissions}
                    companyId={companyId}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/parties/:id"
            element={
              <PermissionGate
                title="Party details"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.view"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyDetailPage
                    permissions={effectivePermissions}
                    companyId={companyId}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/parties/:id/edit"
            element={
              <PermissionGate
                title="Edit party"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="party.manage"
              >
                <Suspense fallback={<RouteLoading />}>
                  <PartyFormPage
                    permissions={effectivePermissions}
                    companyId={companyId}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/reference-data"
            element={
              <PermissionGate
                title="Tax rates"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                anyOf={["master.view", "master.manage"]}
              >
                <Suspense fallback={<RouteLoading />}>
                  <ReferenceDataPage
                    permissions={effectivePermissions}
                    companyId={companyId}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="masters/data-exchange"
            element={
              <Suspense fallback={<RouteLoading />}>
                <DataExchangePage
                  permissions={effectivePermissions}
                  companyId={companyId}
                  companyName={
                    companyOptions.find((company) => company.id === companyId)
                      ?.label ?? ""
                  }
                />
              </Suspense>
            }
          />
          <Route
            path="admin/team"
            element={
              <PermissionGate
                title="Team"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                shellHeadingVisible={false}
                required="members.view"
              >
                <Suspense fallback={<RouteLoading title="Team" />}>
                  <TeamPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    currentUserId={user?.id ?? ""}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="admin/financial-years"
            element={
              <PermissionGate
                title="Financial years"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                shellHeadingVisible={false}
                anyOf={["financial_year.view", "financial_year.manage"]}
              >
                <Suspense fallback={<RouteLoading title="Financial years" />}>
                  <FinancialYearsPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          <Route
            path="admin/company-settings"
            element={
              <PermissionGate
                title="Company settings"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                shellHeadingVisible={false}
                anyOf={["company.view", "company.manage"]}
              >
                <Suspense fallback={<RouteLoading title="Company settings" />}>
                  <CompanySettingsPage
                    key={companyId}
                    permissions={effectivePermissions}
                    companyId={companyId}
                    onCompanyUpdated={handleCompanyUpdated}
                    onCompanyCreated={handleCompanyCreated}
                  />
                </Suspense>
              </PermissionGate>
            }
          />
          {AccountingPage ? (
            <Route
              path="accounting"
              element={
                <PermissionGate
                  title="Payments"
                  permissions={effectivePermissions}
                  permissionsAvailable={permissionState === "ready"}
                  required="accounting.view"
                >
                  <Suspense fallback={<RouteLoading />}>
                    <AccountingPage permissions={effectivePermissions} />
                  </Suspense>
                </PermissionGate>
              }
            />
          ) : null}
          <Route
            path="members"
            element={
              <PermissionGate
                title="Company members"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="members.view"
              >
                <MembersPage />
              </PermissionGate>
            }
          />
          <Route
            path="audit"
            element={
              <PermissionGate
                title="Audit trail"
                permissions={effectivePermissions}
                permissionsAvailable={permissionState === "ready"}
                required="audit.view"
              >
                <AuditPage />
              </PermissionGate>
            }
          />
          <Route
            path="account/password"
            element={
              <PasswordChangePage
                restricted={false}
                onChangePassword={handleChangePassword}
                onSignOut={handleLogout}
                onSuccess={() => navigate("/dashboard", { replace: true })}
              />
            }
          />
          <Route path="*" element={<Normal404Page />} />
        </Route>
      </Routes>
      {sessionSnapshot.state === "idle_warning" ? (
        <div className="session-warning" role="status">
          <span>Your session will end soon due to inactivity.</span>
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              sessionStore.recordActivity();
              void authAdapter
                .me()
                .then(() => {
                  sessionStore.recordActivity();
                })
                .catch((error: unknown) => {
                  if (error instanceof ApiError && error.status === 401) {
                    sessionStore.logout("unauthorized");
                  }
                });
            }}
          >
            Stay signed in
          </button>
        </div>
      ) : null}
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
