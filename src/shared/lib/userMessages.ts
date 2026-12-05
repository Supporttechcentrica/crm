import { ApiError } from "../api/httpClient";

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
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    if (error.status === 403) {
      return "You don't have permission to complete this action.";
    }
    if (error.status === 404) {
      return "The requested record could not be found.";
    }
    if (error.status === 409) {
      return "These changes conflict with the latest information. Refresh and try again.";
    }
    if (error.status === 429) {
      return "You've made too many requests. Wait a moment and try again.";
    }
    if (error.status >= 500) {
      return "The service is temporarily unavailable. Please try again shortly.";
    }
    if (error.status === 422) {
      const message = error.message.trim();
      if (/^(something went wrong|request failed|invalid request)$/i.test(message)) {
        return "Please review the highlighted information and try again.";
      }
    }
    if (error.status === 400) {
      const message = error.message.trim();
      if (/^(something went wrong|request failed|invalid request)$/i.test(message)) {
        return "Please review your request and try again.";
      }
    }
    if (error.kind === "parse" || error.kind === "contract") {
      return "We couldn't process the response from the service. Please try again.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    const message = error.message.trim();
    const isTechnical =
      /^https?:\/\//i.test(message) ||
      /localhost|127\.0\.0\.1|failed to fetch|network ?error|typeerror|econnrefused|err_/i.test(message);
    if (message && !isTechnical) {
      return message;
    }
  }
  return fallback;
}
