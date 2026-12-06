import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PasswordChangePage } from "../features/auth/PasswordChangePage";
import { ApiError } from "../shared/api/httpClient";

describe("password change screen", () => {
  it("shows live policy, mismatch, success, and 422 field errors", async () => {
    const change = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({
          status: 422,
          message: "The given data was invalid.",
          errors: { current_password: ["Current password is incorrect."] },
        }),
      )
      .mockResolvedValueOnce(undefined);
    const success = vi.fn();
    render(
      <PasswordChangePage
        restricted
        onChangePassword={change}
        onSignOut={vi.fn()}
        onSuccess={success}
      />,
    );

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Weak" },
    });
    expect(screen.getByText(/Lowercase letter/)).toHaveAttribute(
      "data-met",
      "true",
    );
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Mismatch1!" },
    });
    expect(
      screen.getByText("New password and confirmation do not match."),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(
      await screen.findByText("Current password is incorrect."),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(
      await screen.findByText("Password changed successfully."),
    ).toBeVisible();
    expect(success).toHaveBeenCalledOnce();
  });

  it("shows a 429 countdown", async () => {
    render(
      <PasswordChangePage
        restricted={false}
        onChangePassword={vi.fn().mockRejectedValue(
          new ApiError({
            status: 429,
            message: "Too many attempts.",
            retryAfterSeconds: 3,
          }),
        )}
        onSignOut={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Retry in 3 seconds")).toBeVisible();
  });

  it("handles 401 and network failures and supports show/hide", async () => {
    const signOut = vi.fn();
    const change = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({
          status: 401,
          message: "Unauthorized",
          kind: "http",
        }),
      )
      .mockRejectedValueOnce(
        new ApiError({
          status: 0,
          kind: "network",
          message:
            "We couldn't connect to the service. Check your connection and try again.",
        }),
      );
    render(
      <PasswordChangePage
        restricted
        onChangePassword={change}
        onSignOut={signOut}
        onSuccess={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show passwords" }));
    expect(screen.getByText("Hide passwords")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(
      await screen.findByText(
        "Your session is no longer valid. Sign in again.",
      ),
    ).toBeVisible();
    expect(signOut).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Hide passwords" }));
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(
      await screen.findByText(
        "We couldn't connect to the service. Check your connection and try again.",
      ),
    ).toBeVisible();
  });
});
