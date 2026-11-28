import { ApiError } from "../../shared/api/httpClient";

export function teamErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

export function retrySeconds(error: unknown): number {
  return error instanceof ApiError && error.status === 429
    ? (error.retryAfterSeconds ?? 1)
    : 0;
}
