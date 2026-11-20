import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SystemStatesPage } from "../features/prototypes/SystemStatesPage";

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
});
