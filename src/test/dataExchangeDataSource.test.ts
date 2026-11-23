import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  DataExchangeContractError,
  getDataExchangeDataSource,
  RealDataExchangeDataSource,
} from "../features/masters/dataExchangeDataSource";
import { MockDataExchangeDataSource } from "../features/masters/dataExchangeMockDataSource";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("real data exchange source", () => {
  const source = new RealDataExchangeDataSource();

  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    sessionStorage.clear();
  });

  it.each([
    ["parties", "csv"],
    ["products", "xlsx"],
  ] as const)(
    "downloads %s as %s using authenticated company scope",
    async (kind, format) => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response("export bytes", {
          status: 200,
          headers: { "Content-Type": "application/octet-stream" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const controller = new AbortController();

      const blob = await source.exportFile(
        "C-101",
        kind,
        format,
        controller.signal,
      );

      const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = new Headers(init.headers);
      expect(blob.size).toBeGreaterThan(0);
      expect(path).toBe(`/api/v1/data-exchange/export/${kind}.${format}`);
      expect(init.method ?? "GET").toBe("GET");
      expect(headers.get("Authorization")).toBe("Bearer test-token");
      expect(headers.get("X-Company-ID")).toBe("C-101");
      expect(init.signal).toBeTruthy();
      expect(init.signal?.aborted).toBe(false);
    },
  );

  it.each([
    ["wrapped response", { data: { imported_count: 2 } }],
    ["bare response", { imported_count: 2 }],
  ])(
    "accepts an import %s and sends the file field",
    async (_label, response) => {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, response));
      vi.stubGlobal("fetch", fetchMock);
      const file = new File(["csv"], "parties.csv", { type: "text/csv" });
      const controller = new AbortController();

      await expect(
        source.importFile("C-101", "parties", file, controller.signal),
      ).resolves.toEqual({ imported_count: 2 });

      const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = new Headers(init.headers);
      expect(path).toBe("/api/v1/data-exchange/import/parties");
      expect(init.method).toBe("POST");
      expect(headers.get("Authorization")).toBe("Bearer test-token");
      expect(headers.get("X-Company-ID")).toBe("C-101");
      expect(headers.get("Content-Type")).toBeNull();
      expect((init.body as FormData).get("file")).toBe(file);
      expect(init.signal).toBeTruthy();
      expect(init.signal?.aborted).toBe(false);
    },
  );

  it.each([
    ["empty response", new Response(null, { status: 204 })],
    ["JSON null response", jsonResponse(200, null)],
  ])("accepts a %s import response", async (_label, response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(
      source.importFile(
        "C-101",
        "products",
        new File(["csv"], "products.csv"),
        new AbortController().signal,
      ),
    ).resolves.toBeNull();
  });

  it("rejects malformed success payloads as contract errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, [])));
    await expect(
      source.importFile(
        "C-101",
        "products",
        new File(["csv"], "products.csv"),
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(DataExchangeContractError);
  });

  it.each([401, 403, 429])(
    "surfaces HTTP %i without retrying",
    async (status) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          jsonResponse(status, { message: "Request rejected" }),
        );
      vi.stubGlobal("fetch", fetchMock);
      await expect(
        source.importFile(
          "C-101",
          "parties",
          new File(["csv"], "parties.csv"),
          new AbortController().signal,
        ),
      ).rejects.toBeInstanceOf(ApiError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("forwards abort on a company-scoped export", async () => {
    const fetchMock = vi.fn(
      (_path: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const request = source.exportFile(
      "C-101",
      "parties",
      "csv",
      controller.signal,
    );
    controller.abort();
    await expect(request).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("data exchange source selection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["development mock mode", true, "true", MockDataExchangeDataSource],
    ["development real mode", true, "false", RealDataExchangeDataSource],
    ["production with mock flag", false, "true", RealDataExchangeDataSource],
  ])(
    "selects the correct source in %s",
    async (_label, dev, mock, expected) => {
      vi.stubEnv("DEV", dev);
      vi.stubEnv("VITE_USE_MOCK_API", mock);
      await expect(getDataExchangeDataSource()).resolves.toBeInstanceOf(
        expected,
      );
    },
  );
});

describe("mock data exchange source", () => {
  const source = new MockDataExchangeDataSource();

  it.each([
    ["csv", "text/csv"],
    ["xlsx", "application/octet-stream"],
  ] as const)("returns a local %s export blob", async (format, type) => {
    await expect(
      source.exportFile(
        "C-101",
        "parties",
        format,
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ size: 19, type });
  });

  it("confirms a local import", async () => {
    await expect(
      source.importFile(
        "C-101",
        "parties",
        new File(["csv"], "parties.csv"),
        new AbortController().signal,
      ),
    ).resolves.toEqual({ message: "Import completed" });
  });

  it("rejects aborted operations and empty mock imports", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      source.exportFile("C-101", "parties", "csv", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    await expect(
      source.importFile(
        "C-101",
        "parties",
        new File([], "empty.csv"),
        new AbortController().signal,
      ),
    ).rejects.toThrow("empty");
    await expect(
      source.importFile(
        "C-101",
        "parties",
        new File(["csv"], "parties.csv"),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
