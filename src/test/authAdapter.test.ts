import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAuthAdapter,
  RealAuthAdapter,
} from "../features/auth/authAdapter";
import { authMeResponseSchema } from "../shared/api/authSchemas.mjs";
import { apiRequest } from "../shared/api/httpClient";

describe("real auth adapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    sessionStorage.clear();
  });

  it("uses the current API login contract and normalizes opaque IDs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        expect(JSON.parse(String(init?.body))).toEqual({
          email: "user@example.com",
          password: "pass",
        });
        return new Response(
          JSON.stringify({
            status: "authenticated",
            access_token: "access-token",
            expires_at: "2026-11-17T10:00:00Z",
            last_login_at: "2026-11-16T10:00:00Z",
            user: { id: 21, name: "Example User", email: "user@example.com" },
            companies: [
              {
                id: 7,
                legal_name: "Example Company",
                trade_name: null,
                gstin: null,
                role: "admin",
                permissions: ["members.view", "sales.view"],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    await expect(
      new RealAuthAdapter().login("user@example.com", "pass"),
    ).resolves.toEqual({
      token: "access-token",
      expiresAt: "2026-11-17T10:00:00Z",
      user: { id: "21", name: "Example User", email: "user@example.com" },
      companies: [
        {
          id: "7",
          legal_name: "Example Company",
          trade_name: null,
          gstin: null,
          role: "admin",
          permissions: ["members.view", "sales.view"],
        },
      ],
    });
  });

  it("accepts login responses without optional expiry metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: "authenticated",
              access_token: "access-token",
              user: { id: 21, name: "Example User", email: "user@example.com" },
              companies: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    const result = await new RealAuthAdapter().login(
      "user@example.com",
      "pass",
    );
    expect(result).not.toHaveProperty("expiresAt");
  });

  it("uses the real adapter by default", () => {
    expect(createAuthAdapter()).toBeInstanceOf(RealAuthAdapter);
  });

  it("cannot select a mock auth adapter in a production build", () => {
    vi.stubEnv("PROD", true);
    expect(createAuthAdapter()).toBeInstanceOf(RealAuthAdapter);
  });

  it.each([
    [401, { message: "Invalid credentials." }],
    [422, { message: "Invalid fields.", errors: { email: ["Required"] } }],
    [429, { message: "Too many attempts." }],
  ])("preserves API login failure status %s", async (status, payload) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(payload), {
            status: Number(status),
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    await expect(
      new RealAuthAdapter().login("user@example.com", "pass"),
    ).rejects.toMatchObject({ status, kind: "http" });
  });

  it("rejects malformed success payloads rather than accepting a fallback session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "ok" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    await expect(
      new RealAuthAdapter().login("user@example.com", "pass"),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("rejects a login payload whose status is not authenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: "locked",
              access_token: "access-token",
              user: { id: 21, name: "Example User", email: "user@example.com" },
              companies: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    await expect(
      new RealAuthAdapter().login("user@example.com", "pass"),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it.each([{ expires_at: 1_700_000_000 }, { last_login_at: 1_700_000_000 }])(
    "rejects malformed session metadata",
    async (metadata) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                status: "authenticated",
                access_token: "access-token",
                user: {
                  id: 21,
                  name: "Example User",
                  email: "user@example.com",
                },
                companies: [],
                ...metadata,
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            ),
        ),
      );

      await expect(
        new RealAuthAdapter().login("user@example.com", "pass"),
      ).rejects.toMatchObject({ name: "ZodError" });
    },
  );

  it("fetches and validates the real profile without returning fixture data", async () => {
    sessionStorage.setItem("finance-crm:token", "session-token");
    const profile = {
      user: {
        id: "real-user",
        name: "Server User",
        email: "server@example.com",
        last_login_at: "2026-11-16T10:00:00Z",
      },
      companies: [
        {
          id: "real-company",
          legal_name: "Server Company Pvt Ltd",
          trade_name: "Server Company",
          gstin: null,
        },
      ],
    };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("/auth/me");
      expect(init?.method).toBeUndefined();
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer session-token",
      );
      return new Response(JSON.stringify(profile), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new RealAuthAdapter().me();
    expect(result).toEqual(authMeResponseSchema.parse(profile));
    expect(result.user.email).not.toBe("finance.user@company.local");
    expect(result.companies[0]?.id).not.toBe("C-1001");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("preserves unauthorized status from the real profile endpoint", async () => {
    sessionStorage.setItem("finance-crm:token", "session-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Unauthorized" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    await expect(new RealAuthAdapter().me()).rejects.toMatchObject({
      status: 401,
    });
  });

  it.each([200, 500])(
    "clears local session resources when logout returns %s",
    async (status) => {
      sessionStorage.setItem("finance-crm:token", "session-token");
      sessionStorage.setItem("finance-crm:company", "C-1001");
      const { CompanyScopedCache } = await import("../shared/api/companyCache");
      const cache = new CompanyScopedCache("C-1001");
      cache.set("C-1001", "test", "value");
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          expect(init?.method).toBe("POST");
          return new Response(
            status === 500
              ? JSON.stringify({ message: "Logout unavailable" })
              : null,
            {
              status,
              headers: { "content-type": "application/json" },
            },
          );
        }),
      );

      const logout = new RealAuthAdapter().logout();
      if (status === 500) {
        await expect(logout).rejects.toMatchObject({ status: 500 });
      } else {
        await expect(logout).resolves.toBeUndefined();
      }

      expect(sessionStorage.getItem("finance-crm:token")).toBeNull();
      expect(sessionStorage.getItem("finance-crm:company")).toBeNull();
      expect(cache.isActive("C-1001")).toBe(false);
      expect(cache.get("C-1001", "test")).toBeUndefined();
    },
  );

  it("aborts in-flight API calls after attempting logout", async () => {
    sessionStorage.setItem("finance-crm:token", "session-token");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes("/auth/logout")) {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      }),
    );

    const pendingRequest = apiRequest<unknown>("https://api.test/pending");
    await new RealAuthAdapter().logout();
    await expect(pendingRequest).rejects.toMatchObject({ kind: "aborted" });
  });

  it("sends the password-change contract", async () => {
    sessionStorage.setItem("finance-crm:token", "session-token");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({
        current_password: "Old!Pass1",
        password: "Strong!Pass1",
        password_confirmation: "Strong!Pass1",
      });
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      new RealAuthAdapter().changePassword(
        "Old!Pass1",
        "Strong!Pass1",
        "Strong!Pass1",
      ),
    ).resolves.toBeUndefined();
  });

  it("accepts an invitation through the public endpoint without company or auth headers", async () => {
    sessionStorage.setItem("finance-crm:token", "existing-session-token");
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("/api/v1/auth/invitations/accept");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        token: "invitation-token",
        password: "Strong!Pass1",
        password_confirmation: "Strong!Pass1",
      });
      const headers = new Headers(init?.headers);
      expect(headers.get("Content-Type")).toBe("application/json");
      expect(headers.get("Authorization")).toBeNull();
      expect(headers.get("X-Company-ID")).toBeNull();
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      new RealAuthAdapter().acceptInvitation(
        "invitation-token",
        "Strong!Pass1",
        "Strong!Pass1",
      ),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
