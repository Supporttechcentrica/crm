import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SystemStatesPage } from "../features/prototypes/SystemStatesPage";
import {
  DashboardPreviewContext,
  type DashboardState,
} from "../features/shell/DashboardPreviewContext";

afterEach(() => {
  vi.useRealTimers();
});

function renderSystemStates() {
  return render(
    <MemoryRouter initialEntries={["/prototypes/system-states"]}>
      <SystemStatesPage />
    </MemoryRouter>,
  );
}

describe("system-state prototype screens", () => {
  it("shows session-ended, forbidden, and not-found messages", () => {
    renderSystemStates();
    expect(
      screen.getByText("Your session has ended. Sign in again."),
    ).toBeVisible();

    const selector = screen.getByRole("combobox", {
      name: "System screen preview",
    });
    fireEvent.change(selector, { target: { value: "forbidden" } });
    expect(
      screen.getByText(
        "You do not have access to this page. An administrator controls access.",
      ),
    ).toBeVisible();

    fireEvent.change(selector, { target: { value: "not-found" } });
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/dashboard");
  });

  it("keeps unavailable permission controls hidden and exposes retry", () => {
    renderSystemStates();
    fireEvent.change(screen.getByLabelText("System screen preview"), {
      target: { value: "permissions-unavailable" },
    });
    expect(
      screen.getByText(
        /Controls are hidden until the server provides permissions/,
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry permissions" }));
    expect(
      screen.getByText(
        "Permissions are still unavailable in this sample preview.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /protected action/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the rate-limit countdown without automatically replaying a request", () => {
    renderSystemStates();
    fireEvent.change(screen.getByLabelText("System screen preview"), {
      target: { value: "rate-limited" },
    });
    const retry = screen.getByRole("button", {
      name: "Try again in 30 seconds",
    });
    expect(retry).toBeDisabled();
    expect(screen.getByText("Request limit reached")).toBeVisible();
    fireEvent.change(screen.getByLabelText("System screen preview"), {
      target: { value: "api-unreachable" },
    });
    expect(screen.getByText("Connection unavailable")).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Read-only page content" }),
    ).toBeVisible();
  });

  it("opens the presentational idle dialog from the state selector", () => {
    renderSystemStates();
    fireEvent.change(screen.getByLabelText("System screen preview"), {
      target: { value: "idle-warning" },
    });
    expect(
      screen.getByRole("dialog", { name: "Your session will end soon" }),
    ).toBeVisible();
    expect(screen.getByText(/does not expose an idle countdown/)).toBeVisible();
  });

  it("renders loading, empty, and error preview states and invokes explicit retry", () => {
    const setState = vi.fn<(state: DashboardState) => void>();
    const renderForState = (state: DashboardState) => (
      <MemoryRouter initialEntries={["/prototypes/system-states"]}>
        <DashboardPreviewContext.Provider value={{ state, setState }}>
          <SystemStatesPage />
        </DashboardPreviewContext.Provider>
      </MemoryRouter>
    );
    const { rerender } = render(renderForState("loading"));
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");

    rerender(renderForState("empty"));
    expect(
      screen.getByText(
        "No additional system details are available in this preview.",
      ),
    ).toBeVisible();

    rerender(renderForState("error"));
    expect(
      screen.getByText("This system-state preview could not be loaded."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(setState).toHaveBeenCalledWith("ready");
  });

  it("runs both idle-dialog actions and allows reopening the preview", () => {
    renderSystemStates();
    const selector = screen.getByLabelText("System screen preview");
    fireEvent.change(selector, { target: { value: "idle-warning" } });

    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect(
      screen.getByText("Stay signed in selected in this preview."),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Show idle-timeout dialog" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      screen.getByText("Sign out selected in this preview."),
    ).toBeVisible();
  });

  it("ignores an unknown screen value and clears preview messages on selection", () => {
    vi.useFakeTimers();
    renderSystemStates();
    const selector = screen.getByLabelText("System screen preview");
    fireEvent.change(selector, { target: { value: "unknown-screen" } });
    expect(
      screen.getByText("Your session has ended. Sign in again."),
    ).toBeVisible();

    fireEvent.change(selector, {
      target: { value: "permissions-unavailable" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry permissions" }));
    expect(
      screen.getByText(
        "Permissions are still unavailable in this sample preview.",
      ),
    ).toBeVisible();
    fireEvent.change(selector, { target: { value: "rate-limited" } });
    expect(
      screen.queryByText(
        "Permissions are still unavailable in this sample preview.",
      ),
    ).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      screen.getByText("No request was sent from this preview."),
    ).toBeVisible();
  });
});
