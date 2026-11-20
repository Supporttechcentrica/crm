import {
  lazy,
  Suspense,
  type FormEvent,
  useEffect,
  useMemo,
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
import { CompanyScopedCache } from "./shared/api/companyCache";
import { AppShell, DashboardPage } from "./features/shell/AppShell";
import {
  MockPermissionSource,
  ServerPermissionSource,
  type Permission,
} from "./shared/permissions";
import { ApiError } from "./shared/api/httpClient";
import { resolveReturnTo } from "./shared/lib/returnTo";

const InvoiceListPage = lazy(() =>
  import("./features/prototypes/InvoicePages").then((module) => ({
    default: module.InvoiceListPage,
  })),
);
const InvoiceBuilderPage = lazy(() =>
  import("./features/prototypes/InvoicePages").then((module) => ({
    default: module.InvoiceBuilderPage,
  })),
);
const ReceiptPrototypePage = lazy(() =>
  import("./features/prototypes/PrototypePages").then((module) => ({
    default: module.ReceiptPrototypePage,
  })),
);
const ExecutiveDashboardPage = lazy(() =>
  import("./features/prototypes/PrototypePages").then((module) => ({
    default: module.ExecutiveDashboardPage,
  })),
);
const DesignPage = lazy(() =>
  import("./features/design/DesignPage").then((module) => ({
    default: module.DesignPage,
  })),
);

function RouteLoading() {
  return (
    <div role="status" aria-busy="true">
      Loading page…
    </div>
  );
}

const storage = new SessionStorageAdapter();
const permissionSource = import.meta.env.PROD
  ? new ServerPermissionSource()
  : new MockPermissionSource();
const authAdapter = createAuthAdapter();

function LoginScreen({
  onLogin,
  notice,
}: {
  onLogin: (email: string, password: string) => Promise<void>;
  notice?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Sign in | Finance CRM";
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      await onLogin(email, password);
    } catch {
      setError("Email or password is incorrect.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="signin-title">
        <div className="brand-block">
          <div className="brand-mark">F</div>
          <div>
            <p className="eyebrow">Internal finance platform</p>
            <h2>Finance CRM</h2>
          </div>
        </div>
        <h1 id="signin-title">Sign in</h1>
        <p className="muted">Sign in to your finance workspace.</p>
        {notice ? (
          <div role="status" className="error-box">
            {notice}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="login-form">
          {error ? (
            <div className="error-box" role="alert" aria-live="polite">
              {error}
            </div>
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

          <button type="submit" className="primary-button" disabled={busy}>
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
      <ul className="pill-list">
        <li>Invoice approval review · 09:42</li>
        <li>Receipt allocation created · 10:12</li>
        <li>GST filing snapshot · 11:05</li>
      </ul>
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
  userEmail,
  lastLoginAt,
  expiresAt,
  companyId,
  onLogout,
  companyOptions,
  onCompanyChange,
  permissions,
  notice,
}: {
  userName: string;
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
}) {
  return (
    <AppShell
      userName={userName}
      userEmail={userEmail}
      lastLoginAt={lastLoginAt}
      expiresAt={expiresAt}
      onLogout={onLogout}
      companySwitcher={
        <CompanySwitcher
          options={companyOptions}
          value={companyId}
          onChange={onCompanyChange}
        />
      }
    >
      {notice ? (
        <div role="alert" className="error-box">
          {notice}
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
  const companyOptions = useMemo(
    () =>
      companies.map((company) => ({
        id: company.id,
        label: company.trade_name ?? company.legal_name,
        gstin: company.gstin,
      })),
    [companies],
  );
  const [authNotice, setAuthNotice] = useState("");
  const [authState, setAuthState] = useState<"anonymous" | "authenticated">(
    () => (storage.getToken() ? "authenticated" : "anonymous"),
  );
  const [profileReady, setProfileReady] = useState(() => !storage.getToken());
  const [companyId, setCompanyId] = useState(
    () => storage.getSelectedCompany() ?? "",
  );
  const [companyCache] = useState(() => new CompanyScopedCache(companyId));
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [sessionSnapshot, setSessionSnapshot] = useState<SessionSnapshot>({
    state: "anonymous",
  });
  const [sessionStore] = useState(
    () =>
      new SessionStore(
        storage,
        () => companyCache.clear(),
        (snapshot) => {
          setSessionSnapshot(snapshot);
          if (snapshot.state === "ended") {
            const destination = resolveReturnTo(
              null,
              `${window.location.pathname}${window.location.search}${window.location.hash}`,
              window.location.origin,
            );
            navigate(`/login?returnTo=${encodeURIComponent(destination)}`, {
              replace: true,
            });
            setPermissions([]);
            setProfileReady(true);
            setAuthState("anonymous");
          }
        },
      ),
  );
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
    return () => {
      window.removeEventListener("pointerdown", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      sessionStore.stop();
    };
  }, [authState, sessionStore]);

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
        setAuthNotice("");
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
        setAuthNotice(
          "Unable to refresh your account details from the server.",
        );
        setProfileReady(true);
      });

    return () => {
      active = false;
    };
  }, [authState, sessionStore]);

  useEffect(() => {
    if (authState !== "authenticated") {
      return;
    }

    let active = true;
    const requestedCompanyId = companyId;
    void permissionSource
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
      });

    return () => {
      active = false;
    };
  }, [authState, companyId, companyCache, companies]);

  const handleCompanyChange = (nextCompanyId: string) => {
    storage.setSelectedCompany(nextCompanyId);
    setCompanyId(nextCompanyId);
    companyCache.switchTo(nextCompanyId);
    setPermissions([]);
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

    companyCache.switchTo(nextCompanyId);
    setUser(result.user);
    setCompanies(result.companies);
    storage.setToken(result.token);
    storage.setSelectedCompany(nextCompanyId);
    storage.setExpiresAt(result.expiresAt ?? null);
    setAuthNotice("");
    setProfileReady(false);
    navigate(destination, { replace: true });
    setPermissions([]);
    setCompanyId(nextCompanyId);
    setAuthState("authenticated");
  };

  const handleLogout = async () => {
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
    }
  };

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

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedShell
              userName={user?.name ?? "Account"}
              userEmail={user?.email}
              lastLoginAt={user?.last_login_at}
              expiresAt={storage.getExpiresAt()}
              companyId={companyId}
              onLogout={handleLogout}
              companyOptions={companyOptions}
              onCompanyChange={handleCompanyChange}
              permissions={permissions}
              notice={authNotice}
            />
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route
            path="prototypes/invoices"
            element={
              <Suspense fallback={<RouteLoading />}>
                <InvoiceListPage />
              </Suspense>
            }
          />
          <Route
            path="prototypes/invoices/new"
            element={
              <Suspense fallback={<RouteLoading />}>
                <InvoiceBuilderPage />
              </Suspense>
            }
          />
          <Route
            path="invoices"
            element={
              <Suspense fallback={<RouteLoading />}>
                <InvoiceListPage />
              </Suspense>
            }
          />
          <Route
            path="prototypes/receipts"
            element={
              <Suspense fallback={<RouteLoading />}>
                <ReceiptPrototypePage />
              </Suspense>
            }
          />
          <Route
            path="prototypes/executive"
            element={
              <Suspense fallback={<RouteLoading />}>
                <ExecutiveDashboardPage />
              </Suspense>
            }
          />
          <Route
            path="_design"
            element={
              <Suspense fallback={<RouteLoading />}>
                <DesignPage />
              </Suspense>
            }
          />
          <Route
            path="members"
            element={
              <PermissionGate permissions={permissions} required="members.view">
                <MembersPage />
              </PermissionGate>
            }
          />
          <Route
            path="audit"
            element={
              <PermissionGate permissions={permissions} required="audit.view">
                <AuditPage />
              </PermissionGate>
            }
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
      {sessionSnapshot.state === "idle_warning" ? (
        <div className="session-warning" role="status">
          <span>Your session will end soon due to inactivity.</span>
          <button
            type="button"
            className="ghost-button"
            onClick={() => sessionStore.recordActivity()}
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
