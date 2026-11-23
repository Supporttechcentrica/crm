import type {
  ManagedRole,
  MemberInvitation,
  TeamMember,
  TeamRole,
  TeamRolesDataSource,
} from "./teamRolesDataSource";

let members: TeamMember[] = [
  {
    id: "mock-owner",
    name: "Jordan Lee",
    email: "jordan@example.test",
    role: "owner",
  },
  {
    id: "mock-accountant",
    name: "Alex Morgan",
    email: "alex@example.test",
    role: "accountant",
  },
];

const roles: TeamRole[] = [
  {
    id: "mock-admin",
    name: "Admin",
    guard_name: "web",
    permissions: [
      { id: "mock-party-view", name: "party.view" },
      { id: "mock-party-manage", name: "party.manage" },
      { id: "mock-sales-view", name: "sales.view" },
      { id: "mock-sales-manage", name: "sales.manage" },
    ],
  },
  {
    id: "mock-accountant-role",
    name: "Accountant",
    guard_name: "web",
    permissions: [
      { id: "mock-accounting-view", name: "accounting.view" },
      { id: "mock-sales-view-accountant", name: "sales.view" },
    ],
  },
  {
    id: "mock-viewer",
    name: "Viewer",
    guard_name: "web",
    permissions: [{ id: "mock-party-viewer", name: "party.view" }],
  },
];

export class MockTeamRolesDataSource implements TeamRolesDataSource {
  async listMembers(
    _companyId: string,
    params: { page: number; per_page: number },
  ) {
    const start = (params.page - 1) * params.per_page;
    return {
      data: members.slice(start, start + params.per_page),
      current_page: params.page,
      last_page: Math.max(1, Math.ceil(members.length / params.per_page)),
      per_page: params.per_page,
      total: members.length,
    };
  }

  async listRoles(_companyId: string) {
    void _companyId;
    return roles.map((role) => ({
      ...role,
      permissions: role.permissions.map((permission) => ({ ...permission })),
    }));
  }

  async addMember(
    _companyId: string,
    input: { email: string; role: ManagedRole },
  ) {
    members = [
      ...members,
      {
        id: `mock-member-${Date.now()}`,
        name: input.email,
        email: input.email,
        role: input.role,
      },
    ];
  }

  inviteMember(_companyId: string, input: MemberInvitation): Promise<void> {
    void _companyId;
    void input;
    return Promise.resolve();
  }

  async changeRole(_companyId: string, userId: string, role: ManagedRole) {
    members = members.map((member) =>
      member.id === userId ? { ...member, role } : member,
    );
  }

  async removeMember(_companyId: string, userId: string) {
    members = members.filter((member) => member.id !== userId);
  }

  resetPassword(_companyId: string, _userId: string): Promise<void> {
    void _companyId;
    void _userId;
    return Promise.resolve();
  }
}
