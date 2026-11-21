import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeControl } from "../shared/ThemeControl";
import {
  applyTheme,
  getSystemTheme,
  readStoredTheme,
  THEME_STORAGE_KEY,
  writeStoredTheme,
} from "../shared/theme";

function setDarkMode(dark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("dark") ? dark : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.removeProperty("color-scheme");
  setDarkMode(false);
});

describe("theme store", () => {
  it("resolves system and persists valid choices", () => {
    expect(getSystemTheme()).toBe("light");
    setDarkMode(true);
    expect(getSystemTheme()).toBe("dark");
    writeStoredTheme("dark");
    expect(readStoredTheme()).toBe("dark");
    expect(applyTheme("dark")).toBe("dark");
  });

  it("ignores unknown values and storage failures", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "unknown");
    expect(readStoredTheme()).toBe("system");

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readStoredTheme()).toBe("system");
    expect(() => writeStoredTheme("light")).not.toThrow();
  });

  it("applies attributes, color-scheme and theme-color", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
    expect(applyTheme("dark")).toBe("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(meta).toHaveAttribute("content", "#121821");
  });

  it("reacts to storage events", () => {
    render(<ThemeControl />);
    fireEvent(
      window,
      new StorageEvent("storage", {
        key: THEME_STORAGE_KEY,
        newValue: "dark",
      }),
    );
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeVisible();
  });

  it("opens the menu with keyboard and closes to focus", () => {
    render(<ThemeControl />);
    const trigger = screen.getByRole("button", { name: "Theme: System" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    const light = screen.getByRole("menuitemradio", { name: "Light" });
    expect(light).toBeVisible();
    fireEvent.keyDown(light, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("sets the no-flash attribute before app mount", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(applyTheme(readStoredTheme())).toBe("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });
});
