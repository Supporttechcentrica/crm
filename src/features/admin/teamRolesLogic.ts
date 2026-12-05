import { ApiError } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";

export function teamErrorText(error: unknown): string {
  return getApiErrorMessage(error, "The request could not be completed.");
}

export function retrySeconds(error: unknown): number {
  return error instanceof ApiError && error.status === 429
    ? (error.retryAfterSeconds ?? 1)
    : 0;
}
