import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ExecutiveDashboardPage } from "../features/prototypes/ExecutivePage";

describe("prototype executive preview", () => {
  it("renders the executive summary preview", () => {
    render(
      <MemoryRouter>
        <ExecutiveDashboardPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Showing the selected company only."),
    ).toBeVisible();
  });
});
