import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { ThemeControl } from "../../shared/ThemeControl";
import { ApiErrorBanner } from "../system/SystemScreens";
import "./login.css";

type LoginScreenProps = {
  onLogin: (email: string, password: string) => Promise<void>;
  notice?: string;
};

const withRequestId = (message: string, requestId?: string | null) =>
  requestId && !message.includes(`Request ID: ${requestId}`)
    ? `${message} Request ID: ${requestId}`
    : message;

function Icon({
  name,
}: {
  name:
    | "mail"
    | "lock"
    | "eye"
    | "eye-off"
    | "arrow"
    | "shield"
    | "receipt"
    | "bank"
    | "check"
    | "trend";
}) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
  switch (name) {
    case "mail":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "eye-off":
      return (
        <svg {...common}>
          <path d="M3 3l18 18" />
          <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.4 7.6C3.9 9.2 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.2-1" />
          <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...common}>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "receipt":
      return (
        <svg {...common}>
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
          <path d="M9 8h6M9 12h6" />
        </svg>
      );
    case "bank":
      return (
        <svg {...common}>
          <path d="M3 10 12 4l9 6H3Z" />
          <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </svg>
      );
    case "trend":
      return (
        <svg {...common}>
          <path d="m3 17 6-6 4 4 8-8" />
          <path d="M15 7h6v6" />
        </svg>
      );
  }
}

function LoginBrandLogo({ label }: { label: string }) {
  return (
    <span className="lg-logo-variants" role="img" aria-label={label}>
      <img
        className="lg-logo lg-logo-light"
        src="/centrica-one-logo.png"
        alt=""
        aria-hidden="true"
        height={40}
      />
      <img
        className="lg-logo lg-logo-dark"
        src="/centrica-one-logo-dark.png"
        alt=""
        aria-hidden="true"
        height={40}
      />
    </span>
  );
}

export function LoginScreen({ onLogin, notice }: LoginScreenProps) {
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
          setError(
            withRequestId("Email or password is incorrect.", caught.requestId),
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
          setError(withRequestId(getApiErrorMessage(caught), caught.requestId));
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
    <div className="lg-root">
      <div className="lg-theme">
        <ThemeControl compact />
      </div>
      <div className="lg-sky" aria-hidden="true">
        <span className="lg-glow lg-glow-a" />
        <span className="lg-glow lg-glow-b" />
        <span className="lg-glow lg-glow-c" />
        <span className="lg-grid" />
      </div>

      <main className="lg-stage" id="main-content">
        {/* Brand story (hidden below 1024px) */}
        <section className="lg-story" aria-label="About Centrica One">
          <div className="lg-brand">
            <LoginBrandLogo label="Centrica One — Smart Billing. Smarter Finance." />
          </div>

          <p className="lg-kicker">Billing, accounting and GST</p>
          <p className="lg-headline">
            Every ledger.
            <br />
            <span>One clear view.</span>
          </p>
          <p className="lg-lede">
            Invoices, receipts and journals in one finance workspace, so closing
            the month feels like a formality.
          </p>

          <ul className="lg-points">
            <li>
              <span className="lg-point-ico">
                <Icon name="shield" />
              </span>
              Role-based access and a full audit trail
            </li>
            <li>
              <span className="lg-point-ico">
                <Icon name="receipt" />
              </span>
              GST-ready invoices in a few clicks
            </li>
            <li>
              <span className="lg-point-ico">
                <Icon name="bank" />
              </span>
              Company-scoped data with strict separation
            </li>
          </ul>

          <div className="lg-cards" aria-hidden="true">
            <div className="lg-card lg-card-main">
              <div className="lg-card-top">
                <span className="lg-chip">
                  <Icon name="bank" />
                  Net cash position
                </span>
                <span className="lg-live">
                  <i />
                  Live
                </span>
              </div>
              <p className="lg-amount">₹ 1,59,18,600</p>
              <p className="lg-delta">
                <Icon name="trend" />
                +12.4% this quarter
              </p>
              <svg
                className="lg-spark"
                viewBox="0 0 260 64"
                preserveAspectRatio="none"
                fill="none"
              >
                <defs>
                  <linearGradient id="lgFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#C084FC" stopOpacity=".45" />
                    <stop offset="1" stopColor="#C084FC" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="lgLine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#C084FC" />
                    <stop offset="1" stopColor="#F59E0B" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 52 C24 48 36 30 60 34 S104 56 130 38 S176 10 200 20 S240 8 260 4 V64 H0 Z"
                  fill="url(#lgFill)"
                />
                <path
                  d="M0 52 C24 48 36 30 60 34 S104 56 130 38 S176 10 200 20 S240 8 260 4"
                  stroke="url(#lgLine)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="lg-card lg-card-gst">
              <span className="lg-badge lg-badge-ok">
                <Icon name="check" />
              </span>
              <div>
                <p className="lg-mini-title">GST return filed</p>
                <p className="lg-mini-sub">On time</p>
              </div>
            </div>
          </div>
        </section>

        {/* Sign-in panel */}
        <section className="lg-panel-wrap" aria-labelledby="signin-title">
          <div className="lg-panel">
            <div className="lg-brand lg-brand-sm">
              <LoginBrandLogo label="Centrica One" />
            </div>

            <p className="lg-eyebrow">Secure sign in</p>
            <h1
              id="signin-title"
              ref={headingRef}
              tabIndex={-1}
              className="lg-title"
            >
              Sign in
            </h1>
            <p className="lg-sub">Sign in to your finance workspace.</p>

            {notice ? (
              <div role="status" className="lg-alert lg-alert-info">
                {notice}
              </div>
            ) : null}

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              className="lg-form"
              noValidate
            >
              {error ? (
                <div className="lg-alert" role="alert" aria-live="polite">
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
                <p className="lg-timer" role="timer" aria-live="polite">
                  Retry in {retrySeconds} seconds
                </p>
              ) : null}

              <div className="lg-field">
                <label htmlFor="login-email">Email</label>
                <div className="lg-input">
                  <Icon name="mail" />
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    autoComplete="username"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="lg-field">
                <label htmlFor="login-password">Password</label>
                <div className="lg-input">
                  <Icon name="lock" />
                  <input
                    id="login-password"
                    type={passwordVisible ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="lg-eye"
                    onClick={() => setPasswordVisible((current) => !current)}
                    aria-label={passwordVisible ? "Hide" : "Show"}
                    aria-pressed={passwordVisible}
                  >
                    <Icon name={passwordVisible ? "eye-off" : "eye"} />
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="lg-submit"
                disabled={busy || retrySeconds > 0}
                aria-busy={busy}
              >
                {busy ? (
                  <>
                    <span className="lg-spinner" aria-hidden="true" />
                    <span>Signing in…</span>
                  </>
                ) : (
                  "Continue"
                )}
              </button>
            </form>

            <p className="lg-foot">
              Authorised users only. Activity is logged.
              <br />
              Contact your administrator to reset your password.
            </p>
          </div>
          <p className="lg-legal">
            &copy; {new Date().getFullYear()} Centrica One
          </p>
        </section>
      </main>
    </div>
  );
}
