import { describe, expect, it } from "vitest";
import { validateEnv } from "../config/env";

describe("environment validation", () => {
  it("uses the configured API default and validates feature flags in development", () => {
    expect(validateEnv({}, false)).toEqual({
      VITE_API_BASE_URL: "https://recreate-veal-bullish.ngrok-free.dev/api/v1",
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
    expect(validateEnv({}, true).VITE_API_BASE_URL).toBe(
      "https://recreate-veal-bullish.ngrok-free.dev/api/v1",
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
