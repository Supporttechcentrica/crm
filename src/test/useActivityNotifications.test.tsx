import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const recentActivity = vi.hoisted(() => ({
  data: [] as Array<{ id: string; timestamp: string }>,
  error: undefined as string | undefined,
  loading: false,
  refetch: vi.fn(),
}));

vi.mock("../features/shell/useRecentActivity", () => ({
  useRecentActivity: () => recentActivity,
}));

import { useActivityNotifications } from "../features/shell/useActivityNotifications";
import { activityMarkerKey } from "../features/shell/recentActivityNotifications";

beforeEach(() => {
  recentActivity.data = [];
  recentActivity.error = undefined;
  recentActivity.loading = false;
  recentActivity.refetch.mockReset();
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe("useActivityNotifications", () => {
  it("initializes the last-seen marker before counting newer activity", async () => {
    recentActivity.data = [{ id: "first", timestamp: "2099-01-01T00:00:00Z" }];
    const key = activityMarkerKey("user-1", "company-1");
    const { result, rerender } = renderHook(
      ({ companyId }) => useActivityNotifications("user-1", companyId, true),
      { initialProps: { companyId: "company-1" } },
    );

    await waitFor(() => {
      expect(localStorage.getItem(key)).toBe("2099-01-01T00:00:00Z");
    });
    expect(result.current.unread).toBe(0);

    act(() => {
      recentActivity.data = [
        { id: "newer", timestamp: "2099-01-02T00:00:00Z" },
        { id: "first", timestamp: "2099-01-01T00:00:00Z" },
      ];
      rerender({ companyId: "company-1" });
    });

    expect(result.current.unread).toBe(1);
  });

  it("loads the marker for the active company when the company changes", async () => {
    const key = activityMarkerKey("user-1", "company-2");
    localStorage.setItem(key, "2099-01-02T00:00:00Z");
    recentActivity.data = [{ id: "newer", timestamp: "2099-01-03T00:00:00Z" }];
    const { result, rerender } = renderHook(
      ({ companyId }) => useActivityNotifications("user-1", companyId, true),
      { initialProps: { companyId: "company-1" } },
    );

    rerender({ companyId: "company-2" });

    await waitFor(() => expect(result.current.unread).toBe(1));
    expect(localStorage.getItem(key)).toBe("2099-01-02T00:00:00Z");
  });
});
