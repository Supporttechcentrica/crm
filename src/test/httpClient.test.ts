import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
  apiDownload,
  apiRequest,
  apiUpload,
  isAbortError,
  newIdempotencyKey,
  parseRetryAfter,
  resolveApiUrl,
  scrub,
} from "../shared/api/httpClient";

function respond(
  status: number,
  body?: string,
  headers: Record<string, string> = { "content-type": "application/json" },
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body ?? null, { status, headers })),
  );
}

describe("http client helpers", () => {
  it("resolves the sales document endpoint against an absolute API base", () => {
    expect(
      resolveApiUrl(
        "/api/v1/sales/documents?document_type=sales_invoice&per_page=25",
        "https://recreate-veal-bullish.ngrok-free.dev/api/v1",
      ),
    ).toBe(
      "https://recreate-veal-bullish.ngrok-free.dev/api/v1/sales/documents?document_type=sales_invoice&per_page=25",
    );
  });

  it("preserves a server mount path in the configured API base", () => {
    expect(
      resolveApiUrl(
        "/api/v1/sales/documents?document_type=sales_invoice&per_page=25",
        "https://centricaone.com/crm/public/api/v1/",
      ),
    ).toBe(
      "https://centricaone.com/crm/public/api/v1/sales/documents?document_type=sales_invoice&per_page=25",
    );
  });

  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-bearer");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("scrubs sensitive fields before logging", () => {
    expect(scrub("token=abcd password=secret")).toBe(
      "[REDACTED]=abcd [REDACTED]=[REDACTED]",
    );
  });

  it("creates a UUID-derived idempotency key with the right format", () => {
    expect(newIdempotencyKey()).toMatch(/^[a-f0-9]{32}$/);
  });

  it.each(["200", "201"])("parses successful status %s", async (status) => {
    respond(Number(status), JSON.stringify({ ok: true }));
    await expect(apiRequest("/api/health")).resolves.toEqual({ ok: true });
  });

  it.each([204, 304])(
    "returns undefined for empty status %s",
    async (status) => {
      respond(status);
      await expect(apiRequest("/api/health")).resolves.toBeUndefined();
    },
  );

  it.each([401, 403, 404, 409, 422, 429, 500])(
    "preserves status and request ID for HTTP %s",
    async (status) => {
      respond(status, JSON.stringify({ message: "request rejected" }), {
        "content-type": "application/json",
        "x-request-id": "req-matrix",
        ...(status === 429 ? { "retry-after": "5" } : {}),
      });
      await expect(apiRequest("/api/resource")).rejects.toMatchObject({
        status,
        message: "request rejected",
        requestId: "req-matrix",
        isRetryable: status === 429 || status >= 500,
      });
    },
  );

  it("notifies the app when the API requires a password change", async () => {
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    respond(
      403,
      JSON.stringify({
        message: "Change your password before using the API.",
        code: "auth.password_change_required",
      }),
    );

    await expect(apiRequest("/api/v1/members")).rejects.toMatchObject({
      code: "auth.password_change_required",
    });
    expect(dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
      }),
    );
  });

  it("flattens nested validation errors while retaining their field paths", async () => {
    respond(
      422,
      JSON.stringify({
        message: "The given data was invalid.",
        errors: { items: [{ amount: ["Must be positive"] }] },
      }),
    );
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      status: 422,
      errors: { "items.0.amount": ["Must be positive"] },
    });
  });

  it("treats a proxy HTML 502 as a non-JSON server error", async () => {
    respond(502, "<html>Bad Gateway</html>", { "content-type": "text/html" });
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      status: 502,
      kind: "parse",
      isRetryable: true,
    });
  });

  it("surfaces malformed JSON with the request ID", async () => {
    respond(500, "not-json", {
      "content-type": "application/json",
      "x-request-id": "req-bad-json",
    });
    await expect(apiRequest("/api/health")).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest("/api/health")).rejects.toMatchObject({
      status: 500,
      kind: "parse",
      requestId: "req-bad-json",
    });
  });

  it("classifies fetch failures as network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      kind: "network",
      status: 0,
    });
  });

  it("recognizes browser and client-library cancellation errors", () => {
    expect(isAbortError(new DOMException("Aborted", "AbortError"))).toBe(true);
    expect(isAbortError({ code: "ERR_CANCELED" })).toBe(true);
    expect(isAbortError(new Error("offline"))).toBe(false);
  });

  it("normalizes client-library cancellation as an aborted API request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue({ code: "ERR_CANCELED" }));
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      kind: "aborted",
      status: 0,
    });
  });

  it("distinguishes timeout from caller cancellation", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const request = apiRequest("/api/resource", { timeoutMs: 100 });
    const timeoutExpectation = expect(request).rejects.toMatchObject({
      kind: "timeout",
    });
    await vi.advanceTimersByTimeAsync(100);
    await timeoutExpectation;

    vi.useRealTimers();
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const cancelled = apiRequest("/api/resource", {
      signal: controller.signal,
    });
    const abortExpectation = expect(cancelled).rejects.toMatchObject({
      kind: "aborted",
    });
    controller.abort();
    await abortExpectation;
  });

  it("requires a company ID and attaches company-scoped headers", async () => {
    await expect(
      apiRequest("/api/company", { scope: "company" }),
    ).rejects.toThrow("A company workspace could not be identified.");
    respond(200, JSON.stringify({ ok: true }));
    await apiRequest("/api/company", {
      scope: "company",
      companyId: "C-101",
    });
    const [, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(new Headers(options?.headers).get("x-company-id")).toBe("C-101");
    expect(new Headers(options?.headers).get("authorization")).toBe(
      "Bearer test-bearer",
    );
    expect(new Headers(options?.headers).get("accept")).toBe(
      "application/json",
    );
    expect(
      new Headers(options?.headers).get("ngrok-skip-browser-warning"),
    ).toBe("true");
  });

  it("uploads multipart data with the file field and browser-managed content type", async () => {
    const form = new FormData();
    const file = new File(["csv contents"], "parties.csv", {
      type: "text/csv",
    });
    form.append("file", file);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ imported: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiUpload("/api/v1/data-exchange/import/parties", form, {
        scope: "company",
        companyId: "C-101",
      }),
    ).resolves.toEqual({ imported: true });

    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(path).toBe("/api/v1/data-exchange/import/parties");
    expect(init.method).toBe("POST");
    expect(headers.get("authorization")).toBe("Bearer test-bearer");
    expect(headers.get("x-company-id")).toBe("C-101");
    expect(headers.get("content-type")).toBeNull();
    expect((init.body as FormData).get("file")).toBe(file);
  });

  it("honours an abort signal passed in multipart request options", async () => {
    const form = new FormData();
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const request = apiUpload("/api/upload", form, {
      scope: "company",
      companyId: "C-101",
      signal: controller.signal,
    });
    const expectation = expect(request).rejects.toMatchObject({
      kind: "aborted",
    });
    controller.abort();
    await expectation;
  });

  it.each([401, 403, 429])(
    "surfaces multipart HTTP %i without retrying",
    async (status) => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: "Upload rejected" }), {
          status,
          headers: {
            "content-type": "application/json",
            ...(status === 429 ? { "retry-after": "5" } : {}),
          },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);
      await expect(
        apiUpload("/api/upload", new FormData()),
      ).rejects.toMatchObject({
        status,
        message: "Upload rejected",
        ...(status === 429 ? { retryAfterSeconds: 5 } : {}),
      });
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["10", 10],
    ["Wed, 21 Oct 2015 07:28:00 GMT", 10],
    ["invalid", undefined],
    ["-1", undefined],
    [null, undefined],
  ])("parses Retry-After value %s", (value, expected) => {
    expect(
      parseRetryAfter(value, Date.parse("Wed, 21 Oct 2015 07:27:50 GMT")),
    ).toBe(expected);
  });

  it("parses Retry-After consistently in downloads", async () => {
    respond(429, JSON.stringify({ message: "slow down" }), {
      "content-type": "application/json",
      "retry-after": "7",
    });
    await expect(apiDownload("/api/file")).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 7,
    });
  });

  it("parses past HTTP-date Retry-After values as zero", () => {
    expect(
      parseRetryAfter(
        "Wed, 21 Oct 2015 07:27:40 GMT",
        Date.parse("Wed, 21 Oct 2015 07:27:50 GMT"),
      ),
    ).toBe(0);
  });

  it("supports JSON media types, text responses, and raw response parsing", async () => {
    respond(200, JSON.stringify({ ok: true }), {
      "content-type": "application/vnd.finance+json",
    });
    await expect(apiRequest("/api/resource")).resolves.toEqual({ ok: true });

    respond(200, "plain response", { "content-type": "text/plain" });
    await expect(apiRequest("/api/resource")).resolves.toBe("plain response");

    respond(200, JSON.stringify({ raw: true }), {
      "content-type": "application/json",
    });
    await expect(
      apiRequest("/api/resource", { parseJson: false }),
    ).resolves.toBe(JSON.stringify({ raw: true }));
  });

  it("handles successful empty responses and empty HTTP error bodies", async () => {
    respond(200);
    await expect(apiRequest("/api/resource")).resolves.toBeUndefined();

    respond(500, "", {
      "x-request-id": "req-empty",
      "retry-after": "4",
    });
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      status: 500,
      message: "We couldn't complete the request. Please try again.",
      requestId: "req-empty",
      retryAfterSeconds: 4,
      isRetryable: true,
    });
  });

  it.each([
    {
      name: "API request falls back to the body request ID",
      download: false,
      headerRequestId: null,
      expectedRequestId: "req-body",
      expectedErrors: { email: ["Invalid address"] },
    },
    {
      name: "API request prefers the request ID header",
      download: false,
      headerRequestId: "req-header",
      expectedRequestId: "req-header",
      expectedErrors: { email: ["Invalid address"] },
    },
    {
      name: "download falls back to the body request ID",
      download: true,
      headerRequestId: null,
      expectedRequestId: "req-body",
      expectedErrors: { email: "Invalid address" },
    },
    {
      name: "download prefers the request ID header",
      download: true,
      headerRequestId: "req-header",
      expectedRequestId: "req-header",
      expectedErrors: { email: "Invalid address" },
    },
  ])(
    "$name and retains the server code",
    async ({
      download,
      headerRequestId,
      expectedRequestId,
      expectedErrors,
    }) => {
      respond(
        422,
        JSON.stringify({
          message: "Something went wrong.",
          errors: { email: "Invalid address" },
          request_id: "req-body",
          code: "validation_failed",
        }),
        {
          "content-type": "application/json",
          ...(headerRequestId ? { "x-request-id": headerRequestId } : {}),
        },
      );
      const request = download
        ? apiDownload("/api/file")
        : apiRequest("/api/resource");
      await expect(request).rejects.toMatchObject({
        message: "Something went wrong.",
        errors: expectedErrors,
        requestId: expectedRequestId,
        code: "validation_failed",
      });
    },
  );

  it("downloads blobs and parses malformed or missing error payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("contents", { status: 200 })),
    );
    await expect(apiDownload("/api/file")).resolves.toMatchObject({ size: 8 });

    respond(502, "<html>gateway</html>", { "content-type": "text/html" });
    await expect(apiDownload("/api/file")).rejects.toMatchObject({
      status: 502,
      message: "Download failed.",
    });

    respond(
      403,
      JSON.stringify({ message: "no access", errors: { code: ["x"] } }),
    );
    await expect(apiDownload("/api/file")).rejects.toMatchObject({
      status: 403,
      message: "no access",
      errors: { code: ["x"] },
    });
  });

  it("classifies download network and unexpected failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(apiDownload("/api/file")).rejects.toMatchObject({
      kind: "network",
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unexpected")));
    await expect(apiDownload("/api/file")).rejects.toMatchObject({
      kind: "contract",
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unexpected")));
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      kind: "contract",
    });
  });

  it("handles already-aborted signals and the API download authorization scope", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            if (init?.signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
            }
          }),
      ),
    );
    await expect(
      apiRequest("/api/resource", { signal: controller.signal }),
    ).rejects.toMatchObject({ kind: "aborted" });

    respond(200, "file", { "content-type": "text/plain" });
    await apiDownload("/api/file", { scope: "public" });
    const [, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    const headers = new Headers(options?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.get("ngrok-skip-browser-warning")).toBe("true");
  });

  it("aborts downloads and sends company context", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const download = apiDownload("/api/file", { signal: controller.signal });
    const expectation = expect(download).rejects.toMatchObject({
      kind: "aborted",
    });
    controller.abort();
    await expectation;

    respond(200, "file", { "content-type": "text/plain" });
    await apiDownload("/api/file", {
      scope: "company",
      companyId: "C-101",
    });
    const [, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    const headers = new Headers(options?.headers);
    expect(headers.get("x-company-id")).toBe("C-101");
    expect(headers.get("authorization")).toBe("Bearer test-bearer");
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.get("ngrok-skip-browser-warning")).toBe("true");
  });

  it("does not send authenticated requests without a stored token", async () => {
    sessionStorage.removeItem("finance-crm:token");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/api/resource")).rejects.toMatchObject({
      kind: "contract",
      message: "Your session is no longer valid. Please sign in again.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses ApiError defaults for incomplete error descriptors", () => {
    expect(new ApiError()).toMatchObject({
      status: 500,
      message: "We couldn't complete the request. Please try again.",
      errors: {},
      kind: "http",
      isRetryable: false,
    });
  });
});
