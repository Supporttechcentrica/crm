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
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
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

  it("allows explicit retry immediately when a 429 has no Retry-After", () => {
    vi.useFakeTimers();
    const onRetry = vi.fn();
    render(
      <ApiErrorBanner
        error={new ApiError({ status: 429 })}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onRetry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("provides generic retry handling for non-rate-limit API failures", () => {
    const onRetry = vi.fn();
    render(
      <ApiErrorBanner
        error={new ApiError({ status: 403, requestId: "request-403" })}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Account details unavailable")).toBeVisible();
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

  it("explains when clipboard access is unavailable", async () => {
    render(<TechnicalDetails requestId="SAMPLE-REQUEST-456" />);
    fireEvent.click(screen.getByText("Technical details"));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() =>
      expect(document.querySelector(".system-copy-status")).toHaveTextContent(
        "Copy is unavailable. Select the request ID to copy it.",
      ),
    );
  });

  it("explains when copying the request ID is rejected", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    render(<TechnicalDetails requestId="SAMPLE-REQUEST-789" />);
    fireEvent.click(screen.getByText("Technical details"));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() =>
      expect(document.querySelector(".system-copy-status")).toHaveTextContent(
        "Could not copy the request ID. Select it to copy it.",
      ),
    );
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
