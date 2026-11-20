import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ApiError } from "../../shared/api/httpClient";
import "./systemScreens.css";

export function TechnicalDetails({ requestId }: { requestId?: string }) {
  const [copyStatus, setCopyStatus] = useState("");

  const copyRequestId = async () => {
    if (!requestId || !navigator.clipboard?.writeText) {
      setCopyStatus("Copy is unavailable. Select the request ID to copy it.");
      return;
    }

    try {
      await navigator.clipboard.writeText(requestId);
      setCopyStatus("Request ID copied.");
    } catch {
      setCopyStatus("Could not copy the request ID. Select it to copy it.");
    }
  };

  return (
    <details className="system-technical-details">
      <summary>Technical details</summary>
      <div className="system-request-id">
        <span>Request ID</span>
        <code>{requestId || "Not available"}</code>
        <button
          type="button"
          className="secondary-button"
          disabled={!requestId}
          onClick={() => void copyRequestId()}
        >
          Copy
        </button>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copyStatus}
      </span>
      {copyStatus ? (
        <p className="system-copy-status" role="status">
          {copyStatus}
        </p>
      ) : null}
    </details>
  );
}

function RetryCountdown({
  seconds,
  onRetry,
}: {
  seconds?: number;
  onRetry: () => void;
}) {
  const initialSeconds =
    seconds !== undefined && Number.isFinite(seconds) && seconds > 0
      ? Math.ceil(seconds)
      : 0;
  const [remaining, setRemaining] = useState(initialSeconds);

  useEffect(() => {
    if (initialSeconds === 0) {
      return;
    }

    const deadline = Date.now() + initialSeconds * 1000;
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialSeconds]);

  return (
    <button
      type="button"
      className="secondary-button"
      disabled={remaining > 0}
      onClick={onRetry}
    >
      {remaining > 0
        ? `Try again in ${remaining} second${remaining === 1 ? "" : "s"}`
        : "Retry"}
    </button>
  );
}

export function ApiErrorBanner({
  error,
  onRetry,
}: {
  error: ApiError;
  onRetry: () => void;
}) {
  const isRateLimited = error.status === 429;
  const isUnreachable = error.kind === "network" || error.kind === "timeout";
  const message = isRateLimited
    ? "Too many requests. Wait before trying again."
    : isUnreachable
      ? "The service is unreachable. The current page remains available in read-only mode."
      : "Account details could not be refreshed. You can try again.";

  return (
    <div className="system-api-banner" role="alert" aria-live="assertive">
      <div className="system-api-banner-copy">
        <strong>
          {isRateLimited
            ? "Request limit reached"
            : isUnreachable
              ? "Connection unavailable"
              : "Account details unavailable"}
        </strong>
        <p>{message}</p>
      </div>
      {isRateLimited ? (
        <RetryCountdown
          key={error.retryAfterSeconds ?? 0}
          seconds={error.retryAfterSeconds}
          onRetry={onRetry}
        />
      ) : (
        <button type="button" className="secondary-button" onClick={onRetry}>
          Retry
        </button>
      )}
      <TechnicalDetails requestId={error.requestId} />
    </div>
  );
}

export function IdleTimeoutDialog({
  remainingSeconds,
  onStay,
  onSignOut,
}: {
  remainingSeconds: number;
  onStay: () => void;
  onSignOut: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    stayRef.current?.focus();
    return () => {
      if (returnFocusRef.current?.isConnected) {
        returnFocusRef.current.focus();
      }
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onStay();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) {
      return;
    }

    const controls = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (controls.length === 0) {
      return;
    }
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="system-dialog-backdrop">
      <section
        ref={dialogRef}
        className="system-idle-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="idle-dialog-title"
        aria-describedby="idle-dialog-description"
        onKeyDown={handleKeyDown}
      >
        <h2 id="idle-dialog-title">Your session will end soon</h2>
        <p id="idle-dialog-description">
          Time remaining: {remainingSeconds} seconds. Stay signed in to
          continue, or sign out now.
        </p>
        <div className="system-dialog-actions">
          <button
            ref={stayRef}
            type="button"
            className="secondary-button"
            onClick={onStay}
          >
            Stay signed in
          </button>
          <button type="button" className="danger-button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </section>
    </div>
  );
}
