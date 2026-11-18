import { describe, expect, it } from "vitest";
import { CompanyScopedCache } from "../shared/api/companyCache";

describe("company-scoped cache", () => {
  it("rejects a stale response after switching companies", () => {
    const cache = new CompanyScopedCache();
    cache.switchTo("company-a");
    cache.switchTo("company-b");

    expect(cache.set("company-a", "invoices", ["stale"])).toBe(false);
    expect(cache.get("company-a", "invoices")).toBeUndefined();
    expect(cache.set("company-b", "invoices", ["current"])).toBe(true);
    expect(cache.get<string[]>("company-b", "invoices")).toEqual(["current"]);
  });

  it("keeps an out-of-order company response out of the active cache", async () => {
    const cache = new CompanyScopedCache();
    let resolveA: (value: string[]) => void = () => {};
    let resolveB: (value: string[]) => void = () => {};
    cache.switchTo("company-a");
    const responseA = new Promise<string[]>((resolve) => {
      resolveA = resolve;
    }).then((value) => cache.set("company-a", "invoices", value));

    cache.switchTo("company-b");
    const responseB = new Promise<string[]>((resolve) => {
      resolveB = resolve;
    }).then((value) => cache.set("company-b", "invoices", value));

    resolveB(["company-b response"]);
    await expect(responseB).resolves.toBe(true);
    resolveA(["stale company-a response"]);
    await expect(responseA).resolves.toBe(false);
    expect(cache.get<string[]>("company-b", "invoices")).toEqual([
      "company-b response",
    ]);
  });

  it("clears company data when switching and on logout", () => {
    const cache = new CompanyScopedCache();
    cache.switchTo("company-a");
    cache.set("company-a", "invoices", ["private"]);
    cache.switchTo("company-b");
    expect(cache.get("company-b", "invoices")).toBeUndefined();
    cache.set("company-b", "invoices", ["private-b"]);
    cache.clear();
    expect(cache.isActive("company-b")).toBe(false);
    expect(cache.get("company-b", "invoices")).toBeUndefined();
  });
});
