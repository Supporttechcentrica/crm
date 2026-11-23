import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { can, type Permission } from "../../shared/permissions";
import { MockModeBanner } from "../masters/MockModeBanner";
import {
  getTeamRolesDataSource,
  type ManagedRole,
  type MemberPage,
  type TeamMember,
  type TeamRole,
} from "./teamRolesDataSource";
import {
  groupRolePermissions,
  retrySeconds,
  searchRoles,
  teamErrorText,
} from "./teamRolesLogic";
import "./teamRoles.css";

type Props = {
  permissions: Permission[];
  companyId: string;
  currentUserId: string;
};

const managedRoles: ManagedRole[] = ["admin", "accountant", "viewer"];
const pageSize = 25;

type Dialog =
  | { kind: "invite" }
  | { kind: "role" | "remove" | "reset"; member: TeamMember }
  | null;

function useRetryCountdown(error: unknown) {
  const [countdown, setCountdown] = useState<{
    error: unknown;
    seconds: number;
  } | null>(null);
  useEffect(() => {
    const delay = retrySeconds(error);
    if (delay <= 0) return undefined;
    const expiresAt = Date.now() + delay * 1000;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setCountdown({ error, seconds });
      if (seconds === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [error]);
  return countdown && countdown.error === error
    ? countdown.seconds
    : retrySeconds(error);
}

function useMembers(
  companyId: string,
  page: number,
  reload: number,
  enabled: boolean,
) {
  const [result, setResult] = useState<{
    companyId: string;
    page: MemberPage | null;
  }>({ companyId: "", page: null });
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );
  const [requestError, setRequestError] = useState<{
    key: string;
    error: unknown;
  } | null>(null);
  const requestKey = JSON.stringify([companyId, page, reload]);
  const error = requestError?.key === requestKey ? requestError.error : null;

  useEffect(() => {
    if (!enabled || !companyId) {
      return undefined;
    }
    const controller = new AbortController();
    void getTeamRolesDataSource()
      .then((source) =>
        source.listMembers(
          companyId,
          { page, per_page: pageSize },
          controller.signal,
        ),
      )
      .then((value) => {
        if (!controller.signal.aborted) {
          setResult({ companyId, page: value });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setRequestError({ key: requestKey, error: caught });
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledRequestKey(requestKey);
      });
    return () => controller.abort();
  }, [companyId, enabled, page, reload, requestKey]);

  return {
    members: result.companyId === companyId ? (result.page?.data ?? []) : [],
    lastPage:
      result.companyId === companyId ? (result.page?.last_page ?? 1) : 1,
    total: result.companyId === companyId ? (result.page?.total ?? 0) : 0,
    loading:
      enabled &&
      Boolean(companyId) &&
      (settledRequestKey !== requestKey || result.companyId !== companyId),
    error,
  };
}

function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  const retryAfter = useRetryCountdown(error);
  const status = error instanceof ApiError ? error.status : 0;
  return (
    <div className="notice-box" role="alert">
      <p>{teamErrorText(error)}</p>
      {status === 403 && <p>Your account cannot access this team resource.</p>}
      {status === 404 && <p>The requested team resource was not found.</p>}
      {status === 429 && retryAfter > 0 && (
        <p>Try again in {retryAfter} seconds.</p>
      )}
      <button type="button" onClick={retry} disabled={retryAfter > 0}>
        Retry
      </button>
    </div>
  );
}

function NoViewPermission({ title }: { title: string }) {
  return (
    <section className="masters-page">
      <header className="page-heading">
        <h1>{title}</h1>
      </header>
      <p className="notice-box" role="alert">
        You do not have access to this feature.
      </p>
    </section>
  );
}

export function TeamPage({ permissions, companyId, currentUserId }: Props) {
  const canView = can("members.view", permissions);
  const canManage = can("members.manage", permissions);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<ManagedRole>("viewer");
  const [selectedRole, setSelectedRole] = useState<ManagedRole>("viewer");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const controllers = useRef(new Set<AbortController>());
  const list = useMembers(companyId, page, reload, canView);
  const mutationRetryAfter = useRetryCountdown(mutationError);

  useEffect(() => {
    const activeControllers = controllers.current;
    return () => {
      activeControllers.forEach((controller) => controller.abort());
      activeControllers.clear();
    };
  }, [companyId]);

  if (!canView) return <NoViewPermission title="Team" />;

  const mutate = async () => {
    if (!dialog || !canManage || busy) return;
    const controller = new AbortController();
    controllers.current.add(controller);
    setBusy(true);
    setMutationError(null);
    setNotice("");
    try {
      const source = await getTeamRolesDataSource();
      if (dialog.kind === "invite") {
        await source.inviteMember(
          companyId,
          {
            name: newName.trim(),
            email: newEmail.trim(),
            role: newRole,
          },
          controller.signal,
        );
        setNotice("Invitation sent.");
      } else if (dialog.kind === "role") {
        await source.changeRole(
          companyId,
          dialog.member.id,
          selectedRole,
          controller.signal,
        );
        setNotice("Member role updated.");
      } else if (dialog.kind === "remove") {
        await source.removeMember(
          companyId,
          dialog.member.id,
          controller.signal,
        );
        setNotice("Member removed.");
      } else {
        await source.resetPassword(
          companyId,
          dialog.member.id,
          controller.signal,
        );
        setNotice("Temporary password email sent.");
      }
      if (!controller.signal.aborted) {
        setDialog(null);
        setNewName("");
        setNewEmail("");
        setReload((value) => value + 1);
      }
    } catch (caught) {
      if (!controller.signal.aborted) setMutationError(caught);
    } finally {
      controllers.current.delete(controller);
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const openRoleDialog = (member: TeamMember) => {
    setSelectedRole(
      managedRoles.includes(member.role as ManagedRole)
        ? (member.role as ManagedRole)
        : "viewer",
    );
    setMutationError(null);
    setDialog({ kind: "role", member });
  };

  return (
    <section className="masters-page">
      <header className="page-heading">
        <div>
          <h1>Team</h1>
          <p>Manage access to this company.</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setMutationError(null);
              setNewName("");
              setNewEmail("");
              setNewRole("viewer");
              setDialog({ kind: "invite" });
            }}
          >
            Invite member
          </button>
        )}
      </header>
      <MockModeBanner />
      {notice && <p role="status">{notice}</p>}
      {list.error ? (
        <ErrorState
          error={list.error}
          retry={() => setReload((value) => value + 1)}
        />
      ) : list.loading ? (
        <p role="status">Loading team members…</p>
      ) : list.members.length === 0 ? (
        <p className="empty-state">No team members found.</p>
      ) : (
        <div className="panel masters-table-panel">
          <div className="table-scroll">
            <table className="masters-table team-table">
              <caption>Team members</caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  {canManage && <th scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {list.members.map((member) => {
                  const protectedRow =
                    member.id === currentUserId ||
                    member.role.toLocaleLowerCase() === "owner";
                  return (
                    <tr key={member.id}>
                      <td>
                        {member.name}
                        {member.id === currentUserId && (
                          <span className="team-you-marker">You</span>
                        )}
                      </td>
                      <td>{member.email}</td>
                      <td>
                        <span className="master-type-chip">{member.role}</span>
                      </td>
                      {canManage && (
                        <td>
                          <div className="team-actions">
                            <button
                              type="button"
                              disabled={protectedRow}
                              aria-label={`Change role for ${member.name}`}
                              onClick={() => openRoleDialog(member)}
                            >
                              Change role
                            </button>
                            <button
                              type="button"
                              disabled={protectedRow}
                              aria-label={`Remove ${member.name}`}
                              onClick={() => {
                                setMutationError(null);
                                setDialog({ kind: "remove", member });
                              }}
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              disabled={protectedRow}
                              aria-label={`Reset password for ${member.name}`}
                              onClick={() => {
                                setMutationError(null);
                                setDialog({ kind: "reset", member });
                              }}
                            >
                              Reset password
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="pagination">
            <p>
              {list.total} {list.total === 1 ? "member" : "members"}
            </p>
            <button
              type="button"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={page <= 1}
            >
              Previous
            </button>
            <span>
              Page {page} of {list.lastPage}
            </span>
            <button
              type="button"
              onClick={() =>
                setPage((value) => Math.min(list.lastPage, value + 1))
              }
              disabled={page >= list.lastPage}
            >
              Next
            </button>
          </div>
        </div>
      )}
      <p className="notice-box">
        Role changes may require the member to sign in again.
      </p>
      {dialog && (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            className="system-dialog team-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-dialog-title"
          >
            <h2 id="team-dialog-title">
              {dialog.kind === "invite"
                ? "Invite member"
                : dialog.kind === "role"
                  ? `Change role for ${dialog.member.name}`
                  : dialog.kind === "remove"
                    ? `Remove ${dialog.member.name}`
                    : `Reset password for ${dialog.member.name}`}
            </h2>
            {dialog.kind === "invite" ? (
              <>
                <label>
                  Name
                  <input
                    type="text"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Email
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Role
                  <select
                    value={newRole}
                    onChange={(event) =>
                      setNewRole(event.target.value as ManagedRole)
                    }
                  >
                    {managedRoles.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  An invitation will be sent. The recipient can create their
                  account after accepting it.
                </p>
              </>
            ) : dialog.kind === "role" ? (
              <>
                <label>
                  Role
                  <select
                    value={selectedRole}
                    onChange={(event) =>
                      setSelectedRole(event.target.value as ManagedRole)
                    }
                  >
                    {managedRoles.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>
                <p>Change this member’s role?</p>
              </>
            ) : dialog.kind === "remove" ? (
              <p>
                Remove {dialog.member.name} from this company? Their access will
                end.
              </p>
            ) : (
              <p>
                A temporary password will be emailed to this member, their
                sessions will end, and they must choose a new password at next
                sign-in.
              </p>
            )}
            {mutationError !== null && (
              <div>
                <p role="alert">{teamErrorText(mutationError)}</p>
                {mutationError instanceof ApiError &&
                  mutationError.status === 429 &&
                  mutationRetryAfter > 0 && (
                    <p role="status">
                      Try again in {mutationRetryAfter} seconds.
                    </p>
                  )}
              </div>
            )}
            <div className="form-actions">
              <button
                type="button"
                onClick={() => {
                  setDialog(null);
                  setMutationError(null);
                }}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void mutate()}
                disabled={
                  busy ||
                  mutationRetryAfter > 0 ||
                  (dialog.kind === "invite" &&
                    (!newName.trim() || !newEmail.trim()))
                }
              >
                {dialog.kind === "invite"
                  ? "Invite member"
                  : dialog.kind === "role"
                    ? "Confirm role change"
                    : dialog.kind === "remove"
                      ? "Confirm remove"
                      : "Confirm reset"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

export function RolesPage({
  permissions,
  companyId,
}: Omit<Props, "currentUserId">) {
  const canView = can("members.view", permissions);
  const [result, setResult] = useState<{
    companyId: string;
    roles: TeamRole[];
  }>({ companyId: "", roles: [] });
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );
  const [requestError, setRequestError] = useState<{
    key: string;
    error: unknown;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([companyId, reload]);
  const loading = canView && settledRequestKey !== requestKey;
  const error = requestError?.key === requestKey ? requestError.error : null;

  useEffect(() => {
    if (!canView) {
      return undefined;
    }
    const controller = new AbortController();
    void getTeamRolesDataSource()
      .then((source) => source.listRoles(companyId, controller.signal))
      .then((roles) => {
        if (!controller.signal.aborted) setResult({ companyId, roles });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setRequestError({ key: requestKey, error: caught });
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledRequestKey(requestKey);
      });
    return () => controller.abort();
  }, [canView, companyId, reload, requestKey]);

  if (!canView) return <NoViewPermission title="Roles" />;
  const roles = searchRoles(
    result.companyId === companyId ? result.roles : [],
    search,
  );

  return (
    <section className="masters-page">
      <header className="page-heading">
        <div>
          <h1>Roles</h1>
          <p>Read-only role permissions for this company.</p>
        </div>
      </header>
      <MockModeBanner />
      <label className="team-search">
        Search roles and permissions
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {error ? (
        <ErrorState
          error={error}
          retry={() => setReload((value) => value + 1)}
        />
      ) : loading || result.companyId !== companyId ? (
        <p role="status">Loading roles…</p>
      ) : roles.length === 0 ? (
        <p className="empty-state">No roles match your search.</p>
      ) : (
        <div className="team-role-list">
          {roles.map((role) => (
            <article className="panel team-role-card" key={role.id}>
              <h2>{role.name}</h2>
              <p>Guard: {role.guard_name}</p>
              {groupRolePermissions(role.permissions).map((group) => (
                <section
                  key={group.name}
                  aria-label={`${group.name} permissions`}
                >
                  <h3>{group.name}</h3>
                  <ul>
                    {group.permissions.map((permission) => (
                      <li key={permission}>{permission}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
