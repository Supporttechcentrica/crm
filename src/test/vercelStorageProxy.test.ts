import { afterEach, describe, expect, it, vi } from "vitest";
import storageProxy from "../../api/storage";

describe("Vercel storage proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("requests image bytes with the ngrok warning bypass header", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api/v1");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "image/webp" }),
      arrayBuffer: async () => new TextEncoder().encode("logo").buffer,
    });
    vi.stubGlobal("fetch", fetchMock);
    const headers = new Map<string, string>();
    const response = {
      statusCode: 0,
      setHeader: vi.fn((name: string, value: string) =>
        headers.set(name, value),
      ),
      end: vi.fn(),
    };

    await storageProxy(
      { method: "GET", url: "/api/storage?path=logo.webp" } as never,
      response as never,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://api.example.test/storage/logo.webp"),
      expect.objectContaining({
        headers: {
          Accept: "image/*",
          "ngrok-skip-browser-warning": "true",
        },
      }),
    );
    expect(response.statusCode).toBe(200);
    expect(headers.get("Content-Type")).toBe("image/webp");
    expect(new TextDecoder().decode(response.end.mock.calls[0]?.[0])).toBe(
      "logo",
    );
  });

  it("rejects ngrok interstitial HTML instead of serving it as an image", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("ngrok warning", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
      ),
    );
    const response = {
      statusCode: 0,
      setHeader: vi.fn(),
      end: vi.fn(),
    };

    await storageProxy(
      { method: "GET", url: "/api/storage?path=logo.webp" } as never,
      response as never,
    );

    expect(response.statusCode).toBe(502);
    expect(response.end).toHaveBeenCalledWith(
      "The image could not be loaded from the backend.",
    );
  });
});
