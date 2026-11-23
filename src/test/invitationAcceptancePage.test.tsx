import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";

const authMocks = vi.hoisted(() => ({
  adapter: {
    acceptInvitation: vi.fn(),
    changePassword: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
  },
}));

vi.mock("../features/auth/authAdapter", () => ({
  createAuthAdapter: () => authMocks.adapter,
}));

import App from "../App";
import { InvitationAcceptancePage } from "../features/auth/InvitationAcceptancePage";

function renderAcceptance(
  onAccept = vi.fn().mockResolvedValue(undefined),
  entry = "/accept-invitation?token=invitation-token",
) {
  return {
    onAccept,
    ...render(
      <MemoryRouter initialEntries={[entry]}>
        <InvitationAcceptancePage onAccept={onAccept} />
      </MemoryRouter>,
    ),
  };
}

describe("invitation acceptance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("submits the token and matching passwords, then offers sign-in", async () => {
    const onAccept = vi.fn().mockResolvedValue(undefined);
    renderAcceptance(onAccept);
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    await waitFor(() =>
      expect(onAccept).toHaveBeenCalledWith(
        "invitation-token",
        "Strong!Pass1",
        "Strong!Pass1",
      ),
    );
    expect(
      await screen.findByText("Invitation accepted. You can now sign in."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByText("Strong!Pass1")).toBeNull();
    expect(screen.queryByDisplayValue("Strong!Pass1")).toBeNull();
  });

  it("blocks mismatched passwords without sending the request", async () => {
    const { onAccept } = renderAcceptance();
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "Different!Pass1" },
    });

    expect(
      screen.getByText("Password and confirmation do not match."),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Accept invitation" }),
    ).toBeDisabled();
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Accept invitation" })
        .closest("form")!,
    );
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("shows a clear invalid-link state when the token is missing", () => {
    const { onAccept } = renderAcceptance(vi.fn(), "/accept-invitation");
    expect(
      screen.getByText("This invitation link is invalid or expired."),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Accept invitation" }),
    ).toBeNull();
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("shows server validation errors and request IDs as plain text", async () => {
    const onAccept = vi.fn().mockRejectedValue(
      new ApiError({
        status: 422,
        message: "The password does not meet the requirements.",
        requestId: "request-42",
      }),
    );
    renderAcceptance(onAccept);
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Weak!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "Weak!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The password does not meet the requirements. Request ID: request-42",
    );
  });

  it.each([
    [
      "an API error without a request ID",
      new ApiError({ status: 422, message: "Invalid invitation." }),
      "Invalid invitation.",
    ],
    [
      "a standard Error",
      new Error("Invitation service unavailable."),
      "Invitation service unavailable.",
    ],
    [
      "an unexpected non-Error failure",
      "unexpected failure",
      "The invitation could not be accepted. Please try again.",
    ],
  ])("shows a safe message for %s", async (_label, failure, message) => {
    const onAccept = vi.fn().mockRejectedValue(failure);
    renderAcceptance(onAccept);
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("makes the acceptance page public at the selected route", async () => {
    authMocks.adapter.acceptInvitation.mockResolvedValue(undefined);
    window.history.replaceState({}, "", "/accept-invitation?token=route-token");
    render(<App />);

    fireEvent.change(await screen.findByLabelText("Password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "Strong!Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    await waitFor(() =>
      expect(authMocks.adapter.acceptInvitation).toHaveBeenCalledWith(
        "route-token",
        "Strong!Pass1",
        "Strong!Pass1",
      ),
    );
  });
});
