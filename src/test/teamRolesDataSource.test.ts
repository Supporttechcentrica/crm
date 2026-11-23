import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  getTeamRolesDataSource,
  isTeamRolesMockMode,
  RealTeamRolesDataSource,
} from "../features/admin/teamRolesDataSource";
import { MockTeamRolesDataSource } from "../features/admin/teamRolesMockDataSource";

const member = {
  id: 17,
  name: "Riley Quinn",
  email: "riley@example.test",
  role: "accountant",
};
const roles = [
  {
    id: 3,
    name: "Admin",
    guard_name: "web",
    permissions: [{ id: 9, name: "party.view" }],
  },
];

function response(
  status: number,
  payload?: unknown,
  headers: Record<string, string> = {},
) {
  return new Response(payload === undefined ? null : JSON.stringify(payload), {
    status,
    headers: {
      ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
  });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn<
    (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  >(async () => responses.shift()!);
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.setItem("finance-crm:token", "session-token");
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("RealTeamRolesDataSource", () => {
  it.each([
    [
      "add member",
      (source: RealTeamRolesDataSource) =>
        source.addMember("company-1", {
          email: "riley@example.test",
          role: "accountant",
        }),
      "/api/v1/members",
      "POST",
      JSON.stringify({ email: "riley@example.test", role: "accountant" }),
    ],
    [
      "invite a new member",
      (source: RealTeamRolesDataSource) =>
        source.inviteMember("company-1", {
          name: "Riley Quinn",
          email: "riley@example.test",
          role: "accountant",
        }),
      "/api/v1/members/invitations",
      "POST",
      JSON.stringify({
        name: "Riley Quinn",
        email: "riley@example.test",
        role: "accountant",
      }),
    ],
    [
      "change role",
      (source: RealTeamRolesDataSource) =>
        source.changeRole("company-1", "user-2", "viewer"),
      "/api/v1/members/user-2",
      "PUT",
      JSON.stringify({ role: "viewer" }),
    ],
    [
      "remove member",
      (source: RealTeamRolesDataSource) =>
        source.removeMember("company-1", "user-2"),
      "/api/v1/members/user-2",
      "DELETE",
      undefined,
    ],
    [
      "reset password",
      (source: RealTeamRolesDataSource) =>
        source.resetPassword("company-1", "user-2"),
      "/api/v1/members/user-2/password/reset",
      "POST",
      undefined,
    ],
  ])(
    "sends %s with company and auth headers",
    async (_name, execute, path, method, body) => {
      const fetchMock = stubFetch(response(204));
      await execute(new RealTeamRolesDataSource());
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(path);
      expect(init?.method).toBe(method);
      expect(init?.body).toBe(body);
      const headers = init?.headers as Headers;
      expect(headers.get("Authorization")).toBe("Bearer session-token");
      expect(headers.get("X-Company-ID")).toBe("company-1");
      if (body) expect(headers.get("Content-Type")).toBe("application/json");
    },
  );

  it("uses a paginated members request without putting search text in the URL", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: [member],
        current_page: 2,
        last_page: 4,
        per_page: 25,
        total: 76,
      }),
    );
    const result = await new RealTeamRolesDataSource().listMembers(
      "company-1",
      { page: 2, per_page: 25 },
    );
    expect(result.data[0]?.id).toBe("17");
    expect(result.current_page).toBe(2);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      "/api/v1/members?page=2&per_page=25",
    );
    const requestHeaders = fetchMock.mock.calls[0]![1]?.headers as Headers;
    expect(requestHeaders.get("Authorization")).toBe("Bearer session-token");
    expect(requestHeaders.get("X-Company-ID")).toBe("company-1");
  });

  it.each([
    ["bare member rows", [member]],
    ["wrapped member rows", { data: [member] }],
    ["wrapped paginated member rows", { data: { data: [member], total: 1 } }],
  ])("unwraps %s", async (_label, payload) => {
    stubFetch(response(200, payload));
    const result = await new RealTeamRolesDataSource().listMembers(
      "company-1",
      { page: 1, per_page: 25 },
    );
    expect(result.data).toEqual([
      {
        id: "17",
        name: "Riley Quinn",
        email: "riley@example.test",
        role: "accountant",
      },
    ]);
  });

  it.each([
    ["bare roles", roles],
    ["wrapped roles", { data: roles }],
  ])("unwraps %s", async (_label, payload) => {
    stubFetch(response(200, payload));
    const result = await new RealTeamRolesDataSource().listRoles("company-1");
    expect(result[0]?.id).toBe("3");
    expect(result[0]?.permissions[0]?.id).toBe("9");
  });

  it("preserves validation, last-owner, access, missing-resource and retry errors", async () => {
    stubFetch(
      response(422, {
        message: "The email is invalid.",
        errors: { email: ["The email is invalid."] },
        code: "VALIDATION_ERROR",
        request_id: "req-422",
      }),
      response(409, { message: "The last owner cannot be demoted." }),
      response(403, { message: "Forbidden." }),
      response(404, { message: "Member not found." }),
      response(429, { message: "Try later." }, { "Retry-After": "42" }),
    );
    const source = new RealTeamRolesDataSource();
    await expect(
      source.addMember("company-1", {
        email: "not-an-email",
        role: "viewer",
      }),
    ).rejects.toMatchObject({
      status: 422,
      message: "The email is invalid.",
      errors: { email: ["The email is invalid."] },
      code: "VALIDATION_ERROR",
      requestId: "req-422",
    });
    await expect(
      source.changeRole("company-1", "owner-1", "admin"),
    ).rejects.toMatchObject({
      status: 409,
      message: "The last owner cannot be demoted.",
    });
    await expect(source.listRoles("company-1")).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      source.removeMember("company-1", "missing"),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      source.resetPassword("company-1", "user-2"),
    ).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 42,
    });
  });

  it.each([
    ["invalid member shape", { data: [{ id: 1, name: "Missing fields" }] }],
    ["invalid role shape", { data: [{ id: 1, name: "Admin" }] }],
  ])("rejects malformed %s with a contract error", async (label, payload) => {
    stubFetch(response(200, payload));
    const source = new RealTeamRolesDataSource();
    const request =
      label === "invalid member shape"
        ? source.listMembers("company-1", { page: 1, per_page: 25 })
        : source.listRoles("company-1");
    await expect(request).rejects.toMatchObject({
      status: 502,
      kind: "contract",
    });
  });

  it("aborts an in-flight company request when its company signal is switched", async () => {
    const fetchMock = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    sessionStorage.setItem("finance-crm:token", "session-token");
    const controller = new AbortController();
    const request = new RealTeamRolesDataSource().listMembers(
      "company-1",
      { page: 1, per_page: 25 },
      controller.signal,
    );
    controller.abort();
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({ kind: "aborted" });
  });

  it("provides paginated mock members and read-only mock roles", async () => {
    const source = new MockTeamRolesDataSource();
    const firstPage = await source.listMembers("company-1", {
      page: 1,
      per_page: 1,
    });
    expect(firstPage.data).toHaveLength(1);
    expect(firstPage.last_page).toBeGreaterThan(1);
    expect(await source.listRoles("company-1")).toHaveLength(3);

    await source.addMember("company-1", {
      email: "new@example.test",
      role: "viewer",
    });
    const totalBeforeInvitation = (
      await source.listMembers("company-1", { page: 1, per_page: 25 })
    ).total;
    await source.inviteMember("company-1", {
      name: "Invited User",
      email: "invite@example.test",
      role: "accountant",
    });
    expect(
      (await source.listMembers("company-1", { page: 1, per_page: 25 })).total,
    ).toBe(totalBeforeInvitation);
    await source.changeRole("company-1", firstPage.data[0]!.id, "admin");
    await source.resetPassword("company-1", firstPage.data[0]!.id);
    await source.removeMember("company-1", firstPage.data[0]!.id);
    expect(
      (
        await source.listMembers("company-1", { page: 1, per_page: 25 })
      ).data.some((entry) => entry.email === "new@example.test"),
    ).toBe(true);
  });

  it("uses the real source outside mock mode and enables mocks only in development mode", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    expect(isTeamRolesMockMode()).toBe(false);
    expect(await getTeamRolesDataSource()).toBeInstanceOf(
      RealTeamRolesDataSource,
    );
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    expect(isTeamRolesMockMode()).toBe(true);
    await expect(getTeamRolesDataSource()).resolves.toBeInstanceOf(
      MockTeamRolesDataSource,
    );
    vi.stubEnv("PROD", true);
    expect(isTeamRolesMockMode()).toBe(false);
    expect(await getTeamRolesDataSource()).toBeInstanceOf(
      RealTeamRolesDataSource,
    );
  });
});
