import { describe, expect, it } from "vitest";
import { resolveReturnTo, sanitizeReturnTo } from "../shared/lib/returnTo";

describe("returnTo sanitization", () => {
  it("preserves safe same-origin app paths, query, and fragment", () => {
    expect(
      sanitizeReturnTo("/dashboard?period=current#summary", "https://crm.test"),
    ).toBe("/dashboard?period=current#summary");
  });

  it.each([
    "dashboard",
    "//attacker.test/path",
    "//crm.test/path",
    "https://attacker.test/path",
    "javascript:alert(1)",
    "/\\attacker.test",
    "/%2f%2fattacker.test",
    "/%5c%5cattacker.test",
    "/%00path",
    "/%1fpath",
    "/%7fpath",
    "/path%0d%0aheader",
    "/line\nbreak",
    null,
    "",
  ])("rejects hostile returnTo input %s", (candidate) => {
    expect(sanitizeReturnTo(candidate, "https://crm.test")).toBeUndefined();
  });

  it.each([
    "https://user@crm.test",
    "https://:password@crm.test",
    "https://crm.test/app",
  ])("rejects an invalid origin %s", (origin) => {
    expect(sanitizeReturnTo("/dashboard", origin)).toBeUndefined();
  });

  it("rejects an invalid URL base", () => {
    expect(sanitizeReturnTo("/dashboard", "not-a-url")).toBeUndefined();
  });

  it("uses a safe fallback when returnTo is hostile or missing", () => {
    expect(
      resolveReturnTo(
        "//attacker.test",
        "/prototypes/invoices",
        "https://crm.test",
      ),
    ).toBe("/prototypes/invoices");
    expect(resolveReturnTo(null, "/dashboard", "https://crm.test")).toBe(
      "/dashboard",
    );
    expect(resolveReturnTo(null, "//attacker.test", "https://crm.test")).toBe(
      "/dashboard",
    );
  });
});
