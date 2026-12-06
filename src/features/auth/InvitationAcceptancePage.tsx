import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { ThemeControl } from "../../shared/ThemeControl";
import { getApiErrorMessage } from "../../shared/lib/userMessages";

type Props = {
  onAccept: (
    token: string,
    password: string,
    passwordConfirmation: string,
  ) => Promise<void>;
};

function errorText(error: unknown): string {
  const message = getApiErrorMessage(
    error,
    "The invitation could not be accepted. Please try again.",
  );
  return error instanceof ApiError &&
    error.requestId &&
    !message.includes(`Request ID: ${error.requestId}`)
    ? `${message} Request ID: ${error.requestId}`
    : message;
}

export function InvitationAcceptancePage({ onAccept }: Props) {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const mismatch =
    confirmation.length > 0 && password !== confirmation
      ? "Password and confirmation do not match."
      : "";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!password || !confirmation || mismatch) return;

    setBusy(true);
    try {
      await onAccept(token, password, confirmation);
      setAccepted(true);
      setPassword("");
      setConfirmation("");
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-theme-control">
        <ThemeControl compact />
      </div>
      <section className="login-panel" aria-labelledby="invitation-title">
        <h1 id="invitation-title">Accept invitation</h1>
        {error && <p role="alert">{error}</p>}
        {accepted ? (
          <div role="status" className="success-box">
            <p>Invitation accepted. You can now sign in.</p>
            <Link to="/login">Sign in</Link>
          </div>
        ) : token ? (
          <form className="login-form" onSubmit={submit}>
            <label>
              <span>Password</span>
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <label>
              <span>Confirm password</span>
              <input
                type="password"
                name="password_confirmation"
                autoComplete="new-password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                aria-invalid={Boolean(mismatch)}
                required
              />
              {mismatch && <small className="field-error">{mismatch}</small>}
            </label>
            <button
              type="submit"
              className="primary-button"
              disabled={busy || !password || !confirmation || Boolean(mismatch)}
            >
              {busy ? "Accepting…" : "Accept invitation"}
            </button>
          </form>
        ) : (
          <p role="alert">This invitation link is invalid or expired.</p>
        )}
      </section>
    </main>
  );
}
