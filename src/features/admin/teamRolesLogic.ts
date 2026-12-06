import { ApiError } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";

export function teamErrorText(error: unknown): string {
  const message = getApiErrorMessage(
    error,
    "The request could not be completed.",
  );
  return error instanceof ApiError &&
    error.requestId &&
    !message.includes(`Request ID: ${error.requestId}`)
    ? `${message} Request ID: ${error.requestId}`
    : message;
}

export function retrySeconds(error: unknown): number {
  return error instanceof ApiError && error.status === 429
    ? (error.retryAfterSeconds ?? 1)
    : 0;
}
