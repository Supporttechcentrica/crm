import { useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { DashboardPreviewContext } from "../shell/DashboardPreviewContext";
import {
  ApiErrorBanner,
  IdleTimeoutDialog,
  TechnicalDetails,
} from "../system/SystemScreens";
import "./systemStates.css";

type SystemScreen =
  | "session-ended"
  | "forbidden"
  | "not-found"
  | "permissions-unavailable"
  | "rate-limited"
  | "api-unreachable"
  | "idle-warning";

const screens: Array<{ value: SystemScreen; label: string }> = [
  { value: "session-ended", label: "401 · Session ended" },
  { value: "forbidden", label: "403 · Access denied" },
  { value: "not-found", label: "404 · Page not found" },
  { value: "permissions-unavailable", label: "Permissions unavailable" },
  { value: "rate-limited", label: "Rate limited" },
  { value: "api-unreachable", label: "API unreachable" },
  { value: "idle-warning", label: "Idle-timeout warning" },
];

function ErrorPreview({
  title,
  message,
  requestId,
  children,
}: {
  title: string;
  message: string;
  requestId?: string;
  children?: ReactNode;
}) {
  return (
    <article className="system-state-card" role="region" aria-label={title}>
      <h2>{title}</h2>
      <p>{message}</p>
      {children}
      <TechnicalDetails requestId={requestId} />
    </article>
  );
}

function PreviewState({
  state,
  onRetry,
  children,
}: {
  state: "ready" | "loading" | "empty" | "error";
  onRetry: () => void;
  children: ReactNode;
}) {
  if (state === "loading") {
    return (
      <div className="system-preview-skeleton" role="status" aria-busy="true">
        <span className="loading-skeleton" />
        <span className="loading-skeleton" />
      </div>
    );
  }
  if (state === "empty") {
    return (
      <p className="system-preview-empty" role="status">
        No additional system details are available in this preview.
      </p>
    );
  }
  if (state === "error") {
    return (
      <div className="system-preview-error">
        <p role="alert">This system-state preview could not be loaded.</p>
        <button type="button" className="secondary-button" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  return children;
}

export function SystemStatesPage() {
  const preview = useContext(DashboardPreviewContext);
  const state = preview?.state ?? "ready";
  const [selectedScreen, setSelectedScreen] =
    useState<SystemScreen>("session-ended");
  const [permissionMessage, setPermissionMessage] = useState("");
  const [idleDialogOpen, setIdleDialogOpen] = useState(true);
  const [idleOutcome, setIdleOutcome] = useState("");
  const retryPreview = () => preview?.setState("ready");
  const showError = (
    title: string,
    message: string,
    requestId?: string,
    children?: ReactNode,
  ) => (
    <ErrorPreview
      title={title}
      message={message}
      requestId={requestId}
      children={children}
    />
  );

  let content: React.ReactNode;
  switch (selectedScreen) {
    case "session-ended":
      content = showError(
        "401 · Session ended",
        "Your session has ended. Sign in again.",
        "SAMPLE-REQUEST-401",
      );
      break;
    case "forbidden":
      content = showError(
        "403 · Access denied",
        "You do not have access to this page. An administrator controls access.",
        "SAMPLE-REQUEST-403",
      );
      break;
    case "not-found":
      content = showError(
        "404 · Page not found",
        "We could not find that page. Check the address or return to your dashboard.",
        undefined,
        <Link className="secondary-button" to="/dashboard">
          Back to dashboard
        </Link>,
      );
      break;
    case "permissions-unavailable":
      content = (
        <ErrorPreview
          title="Permissions unavailable"
          message="Controls are hidden until the server provides permissions. No protected action is available in this state."
          requestId="SAMPLE-REQUEST-PERMISSIONS"
        >
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              setPermissionMessage(
                "Permissions are still unavailable in this sample preview.",
              )
            }
          >
            Retry permissions
          </button>
          {permissionMessage ? (
            <p className="system-preview-status" role="status">
              {permissionMessage}
            </p>
          ) : null}
        </ErrorPreview>
      );
      break;
    case "rate-limited":
      content = (
        <div className="system-state-card system-state-rate-limit">
          <ApiErrorBanner
            error={
              new ApiError({
                status: 429,
                retryAfterSeconds: 30,
                requestId: "SAMPLE-REQUEST-429",
              })
            }
            onRetry={() =>
              setPermissionMessage("No request was sent from this preview.")
            }
          />
          {permissionMessage ? (
            <p className="system-preview-status" role="status">
              {permissionMessage}
            </p>
          ) : null}
        </div>
      );
      break;
    case "api-unreachable":
      content = (
        <div className="system-state-api-preview">
          <ApiErrorBanner
            error={
              new ApiError({
                status: 0,
                kind: "network",
                requestId: "SAMPLE-REQUEST-NETWORK",
              })
            }
            onRetry={() =>
              setPermissionMessage(
                "Retry is user initiated; no request was sent from this preview.",
              )
            }
          />
          <section
            className="system-state-card"
            aria-label="Read-only page content"
          >
            <h2>Page content remains available</h2>
            <p>
              Sample balances remain visible while the service is unreachable.
              This preview does not save or replay any action.
            </p>
            {permissionMessage ? (
              <p className="system-preview-status" role="status">
                {permissionMessage}
              </p>
            ) : null}
          </section>
        </div>
      );
      break;
    case "idle-warning":
      content = (
        <section
          className="system-state-card system-idle-preview"
          aria-label="Idle-timeout warning preview"
        >
          <h2>Idle-timeout warning preview</h2>
          <p>
            The session API does not expose an idle countdown to this screen.
            This sample dialog is driven by a presentation-only value.
          </p>
          {idleOutcome ? (
            <p className="system-preview-status" role="status">
              {idleOutcome}
            </p>
          ) : null}
          {!idleDialogOpen ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => setIdleDialogOpen(true)}
            >
              Show idle-timeout dialog
            </button>
          ) : null}
          {idleDialogOpen ? (
            <IdleTimeoutDialog
              remainingSeconds={60}
              onStay={() => {
                setIdleDialogOpen(false);
                setIdleOutcome("Stay signed in selected in this preview.");
              }}
              onSignOut={() => {
                setIdleDialogOpen(false);
                setIdleOutcome("Sign out selected in this preview.");
              }}
            />
          ) : null}
        </section>
      );
      break;
  }

  return (
    <section className="system-states-page">
      <p className="system-states-intro">
        Review sample system screens. Error identifiers and retry timing on this
        page are presentation fixtures, not a live API response.
      </p>
      <label className="system-screen-select">
        <span>System screen preview</span>
        <select
          aria-label="System screen preview"
          value={selectedScreen}
          onChange={(event) => {
            const nextScreen = screens.find(
              (screen) => screen.value === event.target.value,
            );
            if (!nextScreen) {
              return;
            }
            setSelectedScreen(nextScreen.value);
            setPermissionMessage("");
            setIdleOutcome("");
            setIdleDialogOpen(true);
          }}
        >
          {screens.map((screen) => (
            <option value={screen.value} key={screen.value}>
              {screen.label}
            </option>
          ))}
        </select>
      </label>
      <PreviewState state={state} onRetry={retryPreview}>
        {content}
      </PreviewState>
    </section>
  );
}
