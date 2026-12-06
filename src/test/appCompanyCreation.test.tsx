import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const companyAppMocks = vi.hoisted(() => ({
  login: vi.fn(),
  me: vi.fn(),
  logout: vi.fn(),
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  getSellerSettings: vi.fn(),
  updateSellerSettings: vi.fn(),
  createCompany: vi.fn(),
  getGstStates: vi.fn(),
}));

vi.mock("../features/auth/authAdapter", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../features/auth/authAdapter")>();
  return {
    ...actual,
    createAuthAdapter: () => companyAppMocks,
  };
});

vi.mock("../features/admin/companySettingsDataSource", () => ({
  getCompanySettingsDataSource: () => companyAppMocks,
}));

vi.mock("../features/company/companyDataSource", () => ({
  getCompanyDataSource: () => ({
    createCompany: (...args: unknown[]) =>
      companyAppMocks.createCompany(...args),
  }),
}));

vi.mock("../features/masters/partyDataSource", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../features/masters/partyDataSource")
    >();
  return {
    ...actual,
    getGstStates: (...args: unknown[]) => companyAppMocks.getGstStates(...args),
  };
});

import App from "../App";

const user = {
  id: "user-1",
  name: "Company Owner",
  email: "owner@example.test",
};
const firstCompany = {
  id: "company-1",
  legal_name: "First Company Ltd",
  trade_name: "First Company",
  gstin: null,
  role: "owner",
  permissions: ["company.view", "company.manage"],
};

function setPath(path: string) {
  window.history.replaceState({}, "", path);
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

beforeEach(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "true");
  setPath("/login");
  companyAppMocks.login.mockReset().mockResolvedValue({
    token: "session-token",
    user,
    companies: [firstCompany],
  });
  companyAppMocks.me.mockReset().mockResolvedValue({
    user,
    companies: [firstCompany],
  });
  companyAppMocks.logout.mockReset().mockResolvedValue(undefined);
  companyAppMocks.getProfile.mockReset().mockResolvedValue({
    id: "company-1",
    legal_name: "First Company Ltd",
  });
  companyAppMocks.updateProfile.mockReset().mockResolvedValue(undefined);
  companyAppMocks.getSellerSettings.mockReset().mockResolvedValue({});
  companyAppMocks.updateSellerSettings.mockReset().mockResolvedValue(undefined);
  companyAppMocks.getGstStates
    .mockReset()
    .mockResolvedValue([{ code: "27", name: "Maharashtra" }]);
  companyAppMocks.createCompany.mockReset().mockResolvedValue("company-2");
});

describe("company creation and switching", () => {
  it("refreshes account memberships and selects the created company", async () => {
    const newCompany = {
      id: "company-2",
      legal_name: "Second Company Ltd",
      trade_name: "Second Company",
      gstin: null,
      role: "owner",
      permissions: ["company.view", "company.manage"],
    };
    companyAppMocks.me
      .mockResolvedValueOnce({ user, companies: [firstCompany] })
      .mockResolvedValueOnce({
        user,
        companies: [firstCompany, newCompany],
      });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    setPath("/admin/company-settings");
    fireEvent(window, new PopStateEvent("popstate"));

    fireEvent.click(
      await screen.findByRole("button", { name: "Create company" }),
    );
    fireEvent.change(
      screen.getByLabelText("Legal name", {
        selector: "#new-company-legal_name",
      }),
      { target: { value: "Second Company Ltd" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Create company" }));

    await waitFor(() => {
      expect(companyAppMocks.createCompany).toHaveBeenCalledWith({
        legal_name: "Second Company Ltd",
        currency: "INR",
      });
      expect(companyAppMocks.me).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText("Second Company", {
          selector: ".topbar-company-name",
        }),
      ).toBeVisible();
    });
  });
});
