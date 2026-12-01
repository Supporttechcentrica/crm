import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { ThemeControl } from "../../shared/ThemeControl";

export interface PasswordChangePageProps {
  restricted: boolean;
  onChangePassword: (
    currentPassword: string,
    password: string,
    passwordConfirmation: string,
  ) => Promise<void>;
  onSignOut: () => void;
  onSuccess: () => void;
}

const policyChecks = [
  {
    label: "At least 8 characters",
    test: (value: string) => value.length >= 8,
  },
  { label: "Uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
  { label: "Lowercase letter", test: (value: string) => /[a-z]/.test(value) },
  { label: "Number", test: (value: string) => /\d/.test(value) },
  { label: "Symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export function PasswordChangePage({
  restricted,
  onChangePassword,
  onSignOut,
  onSuccess,
}: PasswordChangePageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [generalError, setGeneralError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    document.title = "Change password | Centrica One";
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = window.setInterval(
      () => setRetrySeconds((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [retrySeconds]);

  const mismatch =
    confirmation.length > 0 && password !== confirmation
      ? "New password and confirmation do not match."
      : "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setGeneralError("");
    setFieldErrors({});
    if (!policyChecks.every((check) => check.test(password)) || mismatch)
      return;
    setBusy(true);
    try {
      await onChangePassword(currentPassword, password, confirmation);
      setSuccess(true);
      setCurrentPassword("");
      setPassword("");
      setConfirmation("");
      onSuccess();
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        setGeneralError("Your session is no longer valid. Sign in again.");
        onSignOut();
      } else if (error instanceof ApiError) {
        if (error.status === 429) {
          setRetrySeconds(error.retryAfterSeconds ?? 60);
          setGeneralError("Too many attempts. Please wait before retrying.");
        } else if (error.status === 422) {
          setFieldErrors(error.errors);
          setGeneralError(error.message);
        } else {
          setGeneralError(
            error.requestId
              ? `${error.message} Request ID: ${error.requestId}`
              : error.message,
          );
        }
      } else {
        setGeneralError("The password could not be changed. Please try again.");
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
      <section className="login-panel" aria-labelledby="change-password-title">
        <h1 id="change-password-title" ref={headingRef} tabIndex={-1}>
          Change password
        </h1>
        {restricted ? (
          <p role="status" className="muted">
            You must change your password before continuing.
          </p>
        ) : null}
        {success ? (
          <div role="status" className="success-box">
            Password changed successfully.
          </div>
        ) : null}
        {generalError ? (
          <div role="alert" className="error-box">
            {generalError}
          </div>
        ) : null}
        {retrySeconds > 0 ? (
          <p role="timer" aria-live="polite">
            Retry in {retrySeconds} seconds
          </p>
        ) : null}

        <form className="login-form" onSubmit={submit}>
          <label>
            <span>Current password</span>
            <input
              type={visible ? "text" : "password"}
              name="current_password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.current_password)}
            />
            {fieldErrors.current_password?.map((message) => (
              <small key={message} className="field-error">
                {message}
              </small>
            ))}
          </label>

          <label>
            <span>New password</span>
            <input
              type={visible ? "text" : "password"}
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
            />
            {fieldErrors.password?.map((message) => (
              <small key={message} className="field-error">
                {message}
              </small>
            ))}
          </label>

          <label>
            <span>Confirm new password</span>
            <input
              type={visible ? "text" : "password"}
              name="password_confirmation"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              aria-invalid={Boolean(
                mismatch || fieldErrors.password_confirmation,
              )}
            />
            {mismatch ? (
              <small className="field-error">{mismatch}</small>
            ) : null}
            {fieldErrors.password_confirmation?.map((message) => (
              <small key={message} className="field-error">
                {message}
              </small>
            ))}
          </label>

          <button
            type="button"
            className="inline-toggle"
            onClick={() => setVisible((value) => !value)}
          >
            {visible ? "Hide passwords" : "Show passwords"}
          </button>

          <div aria-label="Password policy" className="password-policy">
            {policyChecks.map((check) => (
              <div
                key={check.label}
                data-met={check.test(password)}
                aria-live="polite"
              >
                {check.test(password) ? "✓" : "○"} {check.label}
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="primary-button"
            disabled={
              busy ||
              retrySeconds > 0 ||
              !policyChecks.every((check) => check.test(password)) ||
              Boolean(mismatch)
            }
          >
            {busy ? "Changing…" : "Change password"}
          </button>
        </form>
        {restricted ? (
          <button type="button" className="ghost-button" onClick={onSignOut}>
            Sign out
          </button>
        ) : null}
      </section>
    </main>
  );
}
