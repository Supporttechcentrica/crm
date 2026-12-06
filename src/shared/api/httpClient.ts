import { env } from "../../config/env";

export type ApiScope = "public" | "user" | "company";

export const AUTH_PASSWORD_CHANGE_REQUIRED_EVENT =
  "finance-crm:auth-password-change-required";

export type ApiErrorKind =
  "network" | "timeout" | "aborted" | "http" | "parse" | "contract";

export interface ApiErrorShape {
  status?: number;
  message?: string;
  errors?: Record<string, string[]>;
  requestId?: string;
  code?: string;
  retryAfterSeconds?: number;
  kind?: ApiErrorKind;
  isRetryable?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly errors: Record<string, string[]>;
  readonly requestId?: string;
  readonly code?: string;
  readonly retryAfterSeconds?: number;
  readonly kind: ApiErrorKind;
  readonly isRetryable: boolean;

  constructor(data: ApiErrorShape = {}) {
    super(
      data.message ?? "We couldn't complete the request. Please try again.",
    );
    this.name = "ApiError";
    this.status = data.status ?? 500;
    this.errors = data.errors ?? {};
    this.requestId = data.requestId;
    this.code = data.code;
    this.retryAfterSeconds = data.retryAfterSeconds;
    this.kind = data.kind ?? "http";
    this.isRetryable = data.isRetryable ?? false;
  }
}

export type RequestOptions = RequestInit & {
  scope?: ApiScope;
  companyId?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  parseJson?: boolean;
  parseBlob?: boolean;
  onResponse?: (response: Response) => void;
};

export function isAbortError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.kind === "aborted";
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  return (
    ("name" in error && error.name === "AbortError") ||
    ("code" in error && error.code === "ERR_CANCELED")
  );
}

const inFlightRequests = new Set<AbortController>();

function addDefaultHeaders(headers: Headers): void {
  headers.set("Accept", "application/json");
  headers.set("ngrok-skip-browser-warning", "true");
}

export function resolveApiUrl(
  input: string,
  baseUrl = env.VITE_API_BASE_URL,
): string {
  try {
    const apiPrefix = "/api/v1";
    if (
      input === apiPrefix ||
      input.startsWith(`${apiPrefix}/`) ||
      input.startsWith(`${apiPrefix}?`)
    ) {
      const base = new URL(baseUrl, "http://localhost");
      const basePath = base.pathname.replace(/\/+$/, "");
      if (basePath.endsWith(apiPrefix) && basePath !== apiPrefix) {
        const path = `${basePath}${input.slice(apiPrefix.length)}`;
        return /^[a-z][a-z\d+.-]*:\/\//i.test(baseUrl)
          ? new URL(path, base.origin).toString()
          : path;
      }
    }
    return new URL(input, baseUrl).toString();
  } catch {
    return input;
  }
}

export function abortInFlightRequests(): void {
  for (const controller of inFlightRequests) {
    controller.abort();
  }
  inFlightRequests.clear();
}

export function scrub(value: string): string {
  return value
    .replace(/token/gi, "[REDACTED]")
    .replace(/password/gi, "[REDACTED]")
    .replace(/secret/gi, "[REDACTED]");
}

export function newIdempotencyKey(): string {
  return globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 32);
}

function addAuthHeader(headers: Headers, scope: ApiScope): void {
  if (scope === "public") {
    return;
  }
  const token = sessionStorage.getItem("finance-crm:token");
  if (!token) {
    throw new ApiError({
      status: 0,
      kind: "contract",
      message: "Your session is no longer valid. Please sign in again.",
    });
  }
  headers.set("Authorization", `Bearer ${token}`);
}

export function parseRetryAfter(
  value: string | null,
  now = Date.now(),
): number | undefined {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
  }

  const retryAt = Date.parse(trimmed);
  return Number.isNaN(retryAt)
    ? undefined
    : Math.max(0, (retryAt - now) / 1000);
}

function normalizeErrors(value: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  const visit = (item: unknown, path: string) => {
    if (typeof item === "string") {
      if (path) result[path] = [item];
      return;
    }

    if (Array.isArray(item)) {
      const messages = item.filter(
        (entry): entry is string => typeof entry === "string",
      );
      if (messages.length > 0 && path) {
        result[path] = messages;
      } else {
        item.forEach((entry, index) =>
          visit(entry, path ? `${path}.${index}` : String(index)),
        );
      }
      return;
    }

    if (item && typeof item === "object") {
      for (const [key, nested] of Object.entries(item)) {
        visit(nested, path ? `${path}.${key}` : key);
      }
    }
  };

  visit(value, "");
  return result;
}

export async function apiRequest<T>(
  input: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    scope = "user",
    companyId,
    timeoutMs = 30000,
    signal,
    parseJson = true,
    parseBlob = false,
    onResponse,
    ...rest
  } = options;

  if (scope === "company" && !companyId) {
    throw new Error(
      "A company workspace could not be identified. Please select a company and try again.",
    );
  }

  const controller = new AbortController();
  inFlightRequests.add(controller);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    controller.abort(signal.reason);
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }

  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const headers = new Headers(rest.headers ?? {});
    addDefaultHeaders(headers);

    addAuthHeader(headers, scope);

    if (scope === "company" && companyId) {
      headers.set("X-Company-ID", companyId);
    }

    const response = await fetch(resolveApiUrl(input), {
      ...rest,
      headers,
      signal: controller.signal,
    });
    onResponse?.(response);

    if (response.status === 204 || response.status === 304) {
      return undefined as T;
    }

    if (parseBlob) {
      if (!response.ok) {
        throw new ApiError({
          status: response.status,
          kind: "http",
          message: "The PDF could not be downloaded.",
          isRetryable: response.status >= 500,
          requestId: response.headers.get("x-request-id") ?? undefined,
        });
      }
      return (await response.blob()) as T;
    }

    const contentType = response.headers.get("content-type") ?? "";
    const bodyText = await response.text();

    if (!bodyText) {
      if (!response.ok) {
        throw new ApiError({
          status: response.status,
          kind: "http",
          message: "We couldn't complete the request. Please try again.",
          isRetryable: response.status === 429 || response.status >= 500,
          requestId: response.headers.get("x-request-id") ?? undefined,
          retryAfterSeconds: parseRetryAfter(
            response.headers.get("retry-after"),
          ),
        });
      }
      return undefined as T;
    }

    if (
      !contentType.includes("application/json") &&
      !contentType.includes("+json")
    ) {
      if (!response.ok) {
        throw new ApiError({
          status: response.status,
          message:
            "The service returned an unexpected response. Please try again.",
          kind: "parse",
          requestId: response.headers.get("x-request-id") ?? undefined,
          isRetryable: response.status >= 500,
        });
      }
      return bodyText as T;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(bodyText);
    } catch {
      throw new ApiError({
        status: response.status,
        message:
          "The service returned an unexpected response. Please try again.",
        kind: "parse",
        requestId: response.headers.get("x-request-id") ?? undefined,
      });
    }

    if (!response.ok) {
      const errorObject = payload as {
        message?: string;
        errors?: Record<string, string[]>;
        request_id?: string;
        code?: string;
      };
      const error = new ApiError({
        status: response.status,
        message: errorObject.message ?? "Something went wrong.",
        errors: normalizeErrors(errorObject.errors),
        requestId:
          response.headers.get("x-request-id") ?? errorObject.request_id,
        code: errorObject.code,
        kind: "http",
        retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        isRetryable: response.status === 429 || response.status >= 500,
      });
      if (
        error.code === "auth.password_change_required" &&
        typeof window !== "undefined"
      ) {
        window.dispatchEvent(new Event(AUTH_PASSWORD_CHANGE_REQUIRED_EVENT));
      }
      throw error;
    }

    if (parseJson) {
      return payload as T;
    }

    return bodyText as T;
  } catch (error) {
    if (isAbortError(error)) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError({
        status: 0,
        kind: timedOut ? "timeout" : "aborted",
        message: timedOut
          ? "The request timed out."
          : "The request was cancelled.",
      });
    }

    if (error instanceof TypeError) {
      throw new ApiError({
        status: 0,
        kind: "network",
        message:
          "We couldn't connect to the service. Check your connection and try again.",
      });
    }

    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError({
      status: 500,
      kind: "contract",
      message: "We couldn't complete the request. Please try again.",
    });
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
    inFlightRequests.delete(controller);
  }
}

export async function apiUpload<T>(
  input: string,
  form: FormData,
  options: Omit<RequestOptions, "body" | "headers" | "method"> = {},
  signal?: AbortSignal,
): Promise<T> {
  return apiRequest<T>(input, {
    ...options,
    method: "POST",
    body: form,
    signal: signal ?? options.signal,
  });
}

export async function apiDownload(
  input: string,
  options: RequestOptions = {},
): Promise<Blob> {
  const {
    scope = "user",
    companyId,
    signal,
    timeoutMs = 30000,
    ...rest
  } = options;
  const controller = new AbortController();
  inFlightRequests.add(controller);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    controller.abort(signal.reason);
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const headers = new Headers(rest.headers ?? {});
    addDefaultHeaders(headers);
    addAuthHeader(headers, scope);
    if (scope === "company" && companyId) {
      headers.set("X-Company-ID", companyId);
    }

    const response = await fetch(resolveApiUrl(input), {
      ...rest,
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      const raw = await response.text();
      let payload: Record<string, unknown> | undefined;
      try {
        payload = raw ? JSON.parse(raw) : undefined;
      } catch {
        payload = undefined;
      }

      throw new ApiError({
        status: response.status,
        message:
          typeof payload?.message === "string"
            ? payload.message
            : "Download failed.",
        errors:
          payload && typeof payload.errors === "object" && payload.errors
            ? (payload.errors as Record<string, string[]>)
            : {},
        requestId:
          response.headers.get("x-request-id") ??
          (typeof payload?.request_id === "string"
            ? payload.request_id
            : undefined),
        code: typeof payload?.code === "string" ? payload.code : undefined,
        retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        kind: "http",
        isRetryable: response.status === 429 || response.status >= 500,
      });
    }

    return await response.blob();
  } catch (error) {
    if (isAbortError(error)) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError({
        status: 0,
        kind: timedOut ? "timeout" : "aborted",
        message: timedOut
          ? "The request timed out."
          : "The request was cancelled.",
      });
    }
    if (error instanceof TypeError) {
      throw new ApiError({
        status: 0,
        kind: "network",
        message:
          "We couldn't connect to the service. Check your connection and try again.",
      });
    }
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError({
      status: 500,
      kind: "contract",
      message: "We couldn't complete the request. Please try again.",
    });
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
    inFlightRequests.delete(controller);
  }
}
