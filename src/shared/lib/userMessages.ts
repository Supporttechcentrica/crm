import { ApiError } from "../api/httpClient";

const API_ERROR_PLACEHOLDERS = new Set([
  "request failed.",
  "we couldn't complete the request. please try again.",
  "something went wrong",
  "something went wrong.",
  "invalid request",
  "invalid request.",
  "the pdf could not be downloaded.",
]);

function isTechnicalMessage(message: string): boolean {
  return (
    /^https?:\/\//i.test(message) ||
    /localhost|127\.0\.0\.1|failed to fetch|network ?error|typeerror|econnrefused|err_/i.test(
      message,
    )
  );
}

function statusFallback(status: number): string {
  switch (status) {
    case 400:
      return "Please review your request and try again.";
    case 403:
      return "You don't have permission to complete this action.";
    case 404:
      return "The requested record could not be found.";
    case 409:
      return "These changes conflict with the latest information. Refresh and try again.";
    case 422:
      return "Please review the highlighted information and try again.";
    case 429:
      return "You've made too many requests. Wait a moment and try again.";
    default:
      return "We couldn't complete the request. Please try again.";
  }
}

export function serverMessageOf(error: ApiError): string | null {
  const message = error.message.trim();
  return message &&
    !API_ERROR_PLACEHOLDERS.has(message.toLowerCase()) &&
    !isTechnicalMessage(message)
    ? message
    : null;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = "We couldn't complete the request. Please try again.",
): string {
  if (error instanceof ApiError) {
    if (error.kind === "network") {
      return "We couldn't connect to the service. Check your connection and try again.";
    }
    if (error.kind === "timeout") {
      return "The request took too long to complete. Please try again.";
    }
    if (error.kind === "aborted") {
      return "The request was cancelled.";
    }
    if (error.kind === "parse" || error.kind === "contract") {
      return "We couldn't process the response from the service. Please try again.";
    }
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    if (error.status >= 500) {
      return "The service is temporarily unavailable. Please try again shortly.";
    }
    if ([400, 403, 404, 409, 422, 429].includes(error.status)) {
      const message = serverMessageOf(error);
      if (message) return message;
      return statusFallback(error.status);
    }
    return error.message;
  }
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message && !isTechnicalMessage(message)) {
      return message;
    }
  }
  return fallback;
}
