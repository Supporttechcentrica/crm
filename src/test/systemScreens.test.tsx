import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  ApiErrorBanner,
  IdleTimeoutDialog,
  TechnicalDetails,
} from "../features/system/SystemScreens";

afterEach(() => {
  vi.useRealTimers();
});

describe("system screens", () => {
  it("uses Retry-After countdown and retries only after an explicit click", () => {
    vi.useFakeTimers();
    const onRetry = vi.fn();
    render(
      <ApiErrorBanner
        error={
          new ApiError({
            status: 429,
            retryAfterSeconds: 1,
          })
        }
        onRetry={onRetry}
      />,
    );

    const retry = screen.getByRole("button", { name: "Try again in 1 second" });
    expect(retry).toBeDisabled();
    expect(onRetry).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    expect(onRetry).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows a technical-details fallback when the request ID is absent", () => {
    render(<TechnicalDetails />);
    fireEvent.click(screen.getByText("Technical details"));
    expect(screen.getByText("Not available")).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
  });

  it("copies a request ID and announces completion", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<TechnicalDetails requestId="SAMPLE-REQUEST-123" />);

    fireEvent.click(screen.getByText("Technical details"));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("SAMPLE-REQUEST-123");
      expect(document.querySelector(".system-copy-status")).toHaveTextContent(
        "Request ID copied.",
      );
    });
  });

  it("traps focus, handles Escape as Stay signed in, and restores focus", () => {
    const onStay = vi.fn();
    const onSignOut = vi.fn();
    function DialogHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open idle dialog
          </button>
          {open ? (
            <IdleTimeoutDialog
              remainingSeconds={60}
              onStay={() => {
                onStay();
                setOpen(false);
              }}
              onSignOut={onSignOut}
            />
          ) : null}
        </>
      );
    }

    render(<DialogHarness />);
    const trigger = screen.getByRole("button", { name: "Open idle dialog" });
    trigger.focus();
    fireEvent.click(trigger);
    const stay = screen.getByRole("button", { name: "Stay signed in" });
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(stay).toHaveFocus();

    fireEvent.keyDown(stay, { key: "Tab", shiftKey: true });
    expect(signOut).toHaveFocus();
    fireEvent.keyDown(signOut, { key: "Tab" });
    expect(stay).toHaveFocus();
    fireEvent.keyDown(stay, { key: "Escape" });

    expect(onStay).toHaveBeenCalledOnce();
    expect(onSignOut).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it("runs the explicit sign-out action from the idle dialog", () => {
    const onSignOut = vi.fn();
    render(
      <IdleTimeoutDialog
        remainingSeconds={30}
        onStay={vi.fn()}
        onSignOut={onSignOut}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("runs the explicit stay-signed-in action from the idle dialog", () => {
    const onStay = vi.fn();
    render(
      <IdleTimeoutDialog
        remainingSeconds={30}
        onStay={onStay}
        onSignOut={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect(onStay).toHaveBeenCalledOnce();
  });
});
