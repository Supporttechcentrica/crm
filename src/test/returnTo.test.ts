import { describe, expect, it } from "vitest";
import { resolveReturnTo, sanitizeReturnTo } from "../shared/lib/returnTo";

describe("returnTo sanitization", () => {
  it("preserves safe same-origin app paths, query, and fragment", () => {
    expect(
      sanitizeReturnTo("/dashboard?period=current#summary", "https://crm.test"),
    ).toBe("/dashboard?period=current#summary");
  });

  it.each([
    "//attacker.test/path",
    "https://attacker.test/path",
    "javascript:alert(1)",
    "/\\attacker.test",
    "/%2f%2fattacker.test",
    "/path%0d%0aheader",
    null,
    "",
  ])("rejects hostile returnTo input %s", (candidate) => {
    expect(sanitizeReturnTo(candidate, "https://crm.test")).toBeUndefined();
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
