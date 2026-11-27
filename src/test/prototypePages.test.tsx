import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ExecutiveDashboardPage } from "../features/prototypes/ExecutivePage";

describe("executive dashboard access", () => {
  it("requires the dashboard report permission", () => {
    render(
      <MemoryRouter>
        <ExecutiveDashboardPage
          companyId="company-1"
          permissions={[]}
          permissionsAvailable
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Dashboard access required" }),
    ).toBeVisible();
  });
});
