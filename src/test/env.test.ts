import { describe, expect, it } from "vitest";
import { validateEnv } from "../config/env";

describe("environment validation", () => {
  it("requires a URL or explicit mock mode in development", () => {
    expect(() => validateEnv({}, false)).toThrow(
      "Set VITE_USE_MOCK_API=true or provide VITE_API_BASE_URL",
    );
    expect(validateEnv({ VITE_USE_MOCK_API: "true" }, false)).toMatchObject({
      VITE_API_BASE_URL: "/api/v1",
      VITE_USE_MOCK_API: "true",
      VITE_ENABLE_PROTOTYPES: true,
    });
    expect(
      validateEnv(
        {
          VITE_API_BASE_URL: "/backend",
          VITE_ENABLE_PROTOTYPES: "false",
        },
        false,
      ),
    ).toMatchObject({
      VITE_API_BASE_URL: "/backend",
      VITE_ENABLE_PROTOTYPES: false,
    });
  });

  it("accepts same-origin paths and absolute HTTPS URLs in production", () => {
    expect(() => validateEnv({}, true)).toThrow(
      "VITE_API_BASE_URL is required for production builds.",
    );
    expect(
      validateEnv({ VITE_API_BASE_URL: "/api/v1" }, true).VITE_API_BASE_URL,
    ).toBe("/api/v1");
    expect(
      validateEnv({ VITE_API_BASE_URL: "/" }, true).VITE_API_BASE_URL,
    ).toBe("/");
    expect(
      validateEnv(
        { VITE_API_BASE_URL: "https://api.example.test/api/v1" },
        true,
      ).VITE_API_BASE_URL,
    ).toBe("https://api.example.test/api/v1");
  });

  it("rejects malformed, protocol-relative, and insecure absolute production URLs", () => {
    expect(() => validateEnv({ VITE_API_BASE_URL: "not-a-url" }, true)).toThrow(
      "same-origin path or an absolute HTTPS URL",
    );
    expect(() =>
      validateEnv({ VITE_API_BASE_URL: "//api.test/v1" }, true),
    ).toThrow("same-origin path or an absolute HTTPS URL");
    expect(() =>
      validateEnv({ VITE_API_BASE_URL: "/\\api.test/v1" }, true),
    ).toThrow("same-origin path or an absolute HTTPS URL");
    expect(() =>
      validateEnv({ VITE_API_BASE_URL: "http://api.example.test" }, true),
    ).toThrow("same-origin path or an absolute HTTPS URL");
  });
});
