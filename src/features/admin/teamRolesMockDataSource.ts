import type {
  ManagedRole,
  MemberInvitation,
  TeamMember,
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
