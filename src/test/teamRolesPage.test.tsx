import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import type { Permission } from "../shared/permissions";

const teamMocks = vi.hoisted(() => ({
  getDataSource: vi.fn(),
  listMembers: vi.fn(),
  addMember: vi.fn(),
  inviteMember: vi.fn(),
  changeRole: vi.fn(),
  removeMember: vi.fn(),
  resetPassword: vi.fn(),
}));

vi.mock("../features/admin/teamRolesDataSource", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../features/admin/teamRolesDataSource")
    >();
  return {
    ...actual,
    getTeamRolesDataSource: teamMocks.getDataSource,
  };
});

import { TeamPage } from "../features/admin/TeamRolesPage";

const memberRows = [
  {
    id: "me",
    name: "Signed In User",
    email: "signed-in@example.test",
    role: "admin",
  },
  {
    id: "owner",
    name: "Company Owner",
    email: "owner@example.test",
    role: "owner",
  },
  {
    id: "member-2",
    name: "Casey Taylor",
    email: "casey@example.test",
    role: "accountant",
  },
];
function renderTeam(
  permissions: Permission[] = ["members.view"],
  companyId = "company-1",
) {
  return render(
    <MemoryRouter>
      <TeamPage
        permissions={permissions}
        companyId={companyId}
        currentUserId="me"
      />
    </MemoryRouter>,
  );
}

describe("team screen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    teamMocks.listMembers.mockResolvedValue({
      data: memberRows,
      current_page: 1,
      last_page: 2,
      per_page: 25,
      total: 26,
    });
    teamMocks.addMember.mockResolvedValue(undefined);
    teamMocks.inviteMember.mockResolvedValue(undefined);
    teamMocks.changeRole.mockResolvedValue(undefined);
    teamMocks.removeMember.mockResolvedValue(undefined);
    teamMocks.resetPassword.mockResolvedValue(undefined);
    teamMocks.getDataSource.mockResolvedValue({
      listMembers: teamMocks.listMembers,
      addMember: teamMocks.addMember,
      inviteMember: teamMocks.inviteMember,
      changeRole: teamMocks.changeRole,
      removeMember: teamMocks.removeMember,
      resetPassword: teamMocks.resetPassword,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("fails closed without view permission and performs no data request", async () => {
    renderTeam([]);
    expect(
      await screen.findByText("You do not have access to this feature."),
    ).toBeVisible();
    expect(teamMocks.getDataSource).not.toHaveBeenCalled();

    renderTeam(["members.manage"]);
    expect(teamMocks.getDataSource).not.toHaveBeenCalled();
  });

  it("keeps the view-only screen read-only and shows the signed-in member marker", async () => {
    renderTeam(["members.view"]);
    expect(await screen.findByText("Signed In User")).toBeVisible();
    expect(screen.getByText("You")).toBeVisible();
    expect(
      screen.getByText("Role changes may require the member to sign in again."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Invite member" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Remove Casey Taylor" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(teamMocks.listMembers).toHaveBeenLastCalledWith(
        "company-1",
        { page: 2, per_page: 25 },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.getByText("Page 2 · 3 members")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Page 1 · 3 members")).toBeVisible();
  });

  it("renders a member whose role is null without breaking the team list", async () => {
    teamMocks.listMembers.mockResolvedValueOnce({
      data: [
        {
          id: "unassigned",
          name: "Unassigned Member",
          email: "unassigned@example.test",
          role: null,
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });

    renderTeam(["members.view", "members.manage"]);
    expect(await screen.findByText("Unassigned Member")).toBeVisible();
    expect(screen.getByText("No role assigned")).toBeVisible();
  });

  it("uses distinct tones for super admin, admin, and accountant roles", async () => {
    teamMocks.listMembers.mockResolvedValueOnce({
      data: [
        {
          id: "super-admin",
          name: "Platform Lead",
          email: "super-admin@example.test",
          role: "super_admin",
        },
        {
          id: "admin",
          name: "Workspace Admin",
          email: "admin@example.test",
          role: "admin",
        },
        {
          id: "accountant",
          name: "Finance Member",
          email: "accountant@example.test",
          role: "accountant",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 3,
    });

    renderTeam();

    expect(await screen.findByText("Super Admin")).toHaveClass(
      "team-role-chip",
      "is-super-admin",
    );
    expect(screen.getByText("Admin")).toHaveClass("team-role-chip", "is-admin");
    expect(screen.getByText("Accountant")).toHaveClass(
      "team-role-chip",
      "is-accountant",
    );
  });

  it("shows an empty state without requesting data when no company is selected", async () => {
    renderTeam(["members.view"], "");
    expect(await screen.findByText("No team members found.")).toBeVisible();
    expect(teamMocks.getDataSource).not.toHaveBeenCalled();
  });

  it("aborts the prior member request and scopes the next page load to the new company", async () => {
    let resolveMembers!: (result: {
      data: typeof memberRows;
      current_page: number;
      last_page: number;
      per_page: number;
      total: number;
    }) => void;
    teamMocks.listMembers.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveMembers = resolve;
      }),
    );
    const view = renderTeam();
    await waitFor(() => expect(teamMocks.listMembers).toHaveBeenCalledOnce());
    const priorSignal = teamMocks.listMembers.mock.calls[0]?.[2] as AbortSignal;
    expect(screen.getByText("Loading team members…")).toBeVisible();
    view.rerender(
      <MemoryRouter>
        <TeamPage
          permissions={["members.view"]}
          companyId="company-2"
          currentUserId="me"
        />
      </MemoryRouter>,
    );
    expect(priorSignal.aborted).toBe(true);
    await waitFor(() =>
      expect(teamMocks.listMembers).toHaveBeenLastCalledWith(
        "company-2",
        { page: 1, per_page: 25 },
        expect.any(AbortSignal),
      ),
    );
    resolveMembers({
      data: memberRows,
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 3,
    });
  });

  it("shows management actions but disables all actions on self and owner rows", async () => {
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");
    for (const memberName of ["Signed In User", "Company Owner"]) {
      expect(
        screen.getByRole("button", { name: `Change role for ${memberName}` }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: `Remove ${memberName}` }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", {
          name: `Reset password for ${memberName}`,
        }),
      ).toBeDisabled();
    }
    expect(
      screen.getByRole("button", { name: "Change role for Casey Taylor" }),
    ).toBeEnabled();
  });

  it("shows invitation details and confirms the requested role change", async () => {
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");

    fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
    const addDialog = screen.getByRole("dialog", { name: "Invite member" });
    expect(
      within(addDialog).getByText(
        "An invitation will be sent. The recipient can create their account after accepting it.",
      ),
    ).toBeVisible();
    expect(within(addDialog).getByLabelText("Name")).toBeRequired();
    expect(within(addDialog).getByLabelText("Email")).toBeRequired();
    expect(within(addDialog).getByRole("combobox")).toHaveDisplayValue(
      "viewer",
    );
    fireEvent.click(within(addDialog).getByRole("button", { name: "Cancel" }));

    fireEvent.click(
      screen.getByRole("button", { name: "Change role for Casey Taylor" }),
    );
    const roleDialog = screen.getByRole("dialog", {
      name: "Change role for Casey Taylor",
    });
    fireEvent.change(within(roleDialog).getByRole("combobox"), {
      target: { value: "viewer" },
    });
    fireEvent.click(
      within(roleDialog).getByRole("button", { name: "Confirm role change" }),
    );
    await waitFor(() =>
      expect(teamMocks.changeRole).toHaveBeenCalledWith(
        "company-1",
        "member-2",
        "viewer",
        expect.any(AbortSignal),
      ),
    );
  });

  it("invites a member and confirms removal before deleting", async () => {
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");

    fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
    let dialog = screen.getByRole("dialog", { name: "Invite member" });
    fireEvent.change(within(dialog).getByLabelText("Name"), {
      target: { value: "New Member" },
    });
    fireEvent.change(within(dialog).getByLabelText("Email"), {
      target: { value: "new-member@example.test" },
    });
    fireEvent.change(within(dialog).getByRole("combobox"), {
      target: { value: "accountant" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Invite member" }),
    );
    expect(await screen.findByText("Invitation sent.")).toBeVisible();
    expect(teamMocks.inviteMember).toHaveBeenCalledWith(
      "company-1",
      {
        name: "New Member",
        email: "new-member@example.test",
        role: "accountant",
      },
      expect.any(AbortSignal),
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Casey Taylor" }),
    );
    dialog = screen.getByRole("dialog", { name: "Remove Casey Taylor" });
    expect(
      within(dialog).getByText(
        "Remove Casey Taylor from this company? Their access will end.",
      ),
    ).toBeVisible();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm remove" }),
    );
    expect(await screen.findByText("Member removed.")).toBeVisible();
    expect(teamMocks.removeMember).toHaveBeenCalledWith(
      "company-1",
      "member-2",
      expect.any(AbortSignal),
    );
  });

  it("confirms reset text exactly and never renders a temporary password", async () => {
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");
    fireEvent.click(
      screen.getByRole("button", { name: "Reset password for Casey Taylor" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Reset password for Casey Taylor",
    });
    expect(
      within(dialog).getByText(
        "A temporary password will be emailed to this member, their sessions will end, and they must choose a new password at next sign-in.",
      ),
    ).toBeVisible();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm reset" }),
    );
    expect(
      await screen.findByText("Temporary password email sent."),
    ).toBeVisible();
    expect(teamMocks.resetPassword).toHaveBeenCalledWith(
      "company-1",
      "member-2",
      expect.any(AbortSignal),
    );
    expect(screen.queryByText(/temporary password:\s*\S+/i)).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeNull();
  });

  it("renders conflict and validation messages as plain text", async () => {
    for (const status of [409, 422]) {
      teamMocks.inviteMember.mockRejectedValueOnce(
        new ApiError({
          status,
          message:
            status === 409
              ? "This person is already a member."
              : "The email is invalid.",
        }),
      );
      const { unmount } = renderTeam(["members.view", "members.manage"]);
      await screen.findByText("Casey Taylor");
      fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
      const dialog = screen.getByRole("dialog", { name: "Invite member" });
      fireEvent.change(within(dialog).getByLabelText("Name"), {
        target: { value: "New Member" },
      });
      fireEvent.change(within(dialog).getByLabelText("Email"), {
        target: { value: "person@example.test" },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Invite member" }),
      );
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        status === 409
          ? "This person is already a member."
          : "The email is invalid.",
      );
      unmount();
    }

    teamMocks.changeRole.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "The last owner cannot be demoted.",
      }),
    );
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");
    fireEvent.click(
      screen.getByRole("button", { name: "Change role for Casey Taylor" }),
    );
    const roleDialog = screen.getByRole("dialog", {
      name: "Change role for Casey Taylor",
    });
    fireEvent.click(
      within(roleDialog).getByRole("button", { name: "Confirm role change" }),
    );
    expect(await within(roleDialog).findByRole("alert")).toHaveTextContent(
      "The last owner cannot be demoted.",
    );
  });

  it("shows empty and retryable 403/429 list states", async () => {
    teamMocks.listMembers.mockResolvedValueOnce({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 0,
    });
    const empty = renderTeam();
    expect(await screen.findByText("No team members found.")).toBeVisible();
    empty.unmount();

    teamMocks.listMembers.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        message: "Forbidden by policy.",
        requestId: "req-403",
      }),
    );
    const denied = renderTeam();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Request ID: req-403",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    denied.unmount();

    teamMocks.listMembers.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Rate limited.",
        retryAfterSeconds: 30,
      }),
    );
    renderTeam();
    expect(await screen.findByRole("alert")).toHaveTextContent("Rate limited.");
    expect(await screen.findByText("Try again in 30 seconds.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry" })).toBeDisabled();
  });

  it("clears a stale list error when a later request with the same key succeeds", async () => {
    teamMocks.listMembers
      .mockRejectedValueOnce(
        new ApiError({
          status: 502,
          kind: "contract",
          message: "The server returned malformed team data.",
        }),
      )
      .mockResolvedValueOnce({
        data: memberRows,
        current_page: 1,
        last_page: 2,
        per_page: 25,
        total: 26,
      });

    const view = renderTeam();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't process the response from the service. Please try again.",
    );

    view.rerender(
      <MemoryRouter>
        <TeamPage permissions={[]} companyId="company-1" currentUserId="me" />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("You do not have access to this feature."),
    ).toBeVisible();

    view.rerender(
      <MemoryRouter>
        <TeamPage
          permissions={["members.view"]}
          companyId="company-1"
          currentUserId="me"
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Signed In User")).toBeVisible();
    expect(
      screen.queryByText(
        "We couldn't process the response from the service. Please try again.",
      ),
    ).not.toBeInTheDocument();
  });

  it("renders a missing-resource state and throttled mutation feedback", async () => {
    teamMocks.listMembers.mockRejectedValueOnce(
      new ApiError({ status: 404, message: "Members not found." }),
    );
    const missing = renderTeam();
    expect(
      await screen.findByText("The requested team resource was not found."),
    ).toBeVisible();
    missing.unmount();

    teamMocks.resetPassword.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Reset rate limited.",
        retryAfterSeconds: 25,
      }),
    );
    renderTeam(["members.view", "members.manage"]);
    await screen.findByText("Casey Taylor");
    fireEvent.click(
      screen.getByRole("button", { name: "Reset password for Casey Taylor" }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Confirm reset",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Reset rate limited.",
    );
    expect(await screen.findByText("Try again in 25 seconds.")).toBeVisible();
    expect(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Confirm reset",
      }),
    ).toBeDisabled();
  });

  it.each([
    ["mock enabled", "true", true],
    ["mock disabled", "false", false],
  ])("shows the mock banner only when %s", async (_label, enabled, visible) => {
    vi.stubEnv("VITE_USE_MOCK_API", enabled);
    renderTeam();
    await screen.findByText("Signed In User");
    const banner = screen.queryByText(
      "Development mock data is enabled. Changes are not sent to the server.",
    );
    if (visible) expect(banner).toBeVisible();
    else expect(banner).toBeNull();
  });
});
