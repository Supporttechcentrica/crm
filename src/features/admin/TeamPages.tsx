import { useEffect, useRef, useState, type FormEvent } from "react";
import { can, type Permission } from "../../shared/permissions";
import "../../features/masters/masters.css";

type Props = { permissions: Permission[] };

type Member = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "accountant" | "viewer";
};

const initialMembers: Member[] = [
  {
    id: "member-1",
    name: "Example Owner",
    email: "owner@example.test",
    role: "owner",
  },
  {
    id: "member-2",
    name: "Example Accountant",
    email: "accountant@example.test",
    role: "accountant",
  },
  {
    id: "member-3",
    name: "Example Viewer",
    email: "viewer@example.test",
    role: "viewer",
  },
];

export function TeamPage({ permissions }: Props & { signedInUserId?: string }) {
  const [members, setMembers] = useState(initialMembers);
  const [dialog, setDialog] = useState<
    "add" | "role" | "remove" | "reset" | null
  >(null);
  const [selected, setSelected] = useState<Member | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "accountant" | "viewer">(
    "accountant",
  );
  const [message, setMessage] = useState("");
  const dialogRef = useRef<HTMLElement>(null);
  const manage = can("members.manage", permissions);

  useEffect(() => {
    if (!dialog) return;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialog(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dialog]);

  const submitAdd = (event: FormEvent) => {
    event.preventDefault();
    if (email.toLowerCase().includes("duplicate")) {
      setMessage("A member with this email already exists.");
      return;
    }
    setMembers((current) => [
      ...current,
      {
        id: `member-${current.length + 1}`,
        name: "Example Member",
        email,
        role,
      },
    ]);
    setEmail("");
    setDialog(null);
  };

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 tabIndex={-1}>Team</h1>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => setDialog("add")}
          >
            Add member
          </button>
        ) : null}
      </header>
      {message ? (
        <div className="error-box" role="alert">
          {message}
        </div>
      ) : null}
      <div className="panel masters-table-panel">
        <div className="table-scroll">
          <table className="masters-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const ownRow = member.id === "member-1";
                return (
                  <tr key={member.id}>
                    <td>
                      {member.name}
                      {ownRow ? (
                        <span className="field-hint"> (You)</span>
                      ) : null}
                    </td>
                    <td>{member.email}</td>
                    <td>
                      <span className="master-type-chip">{member.role}</span>
                    </td>
                    <td>
                      {manage && !ownRow ? (
                        <div className="chip-row">
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={member.role === "owner"}
                            onClick={() => {
                              setSelected(member);
                              setRole(
                                member.role === "owner"
                                  ? "accountant"
                                  : member.role,
                              );
                              setDialog("role");
                            }}
                          >
                            Change role
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => {
                              setSelected(member);
                              setDialog("reset");
                            }}
                          >
                            Reset password
                          </button>
                          <button
                            type="button"
                            className="danger-button"
                            disabled={member.role === "owner"}
                            onClick={() => {
                              setSelected(member);
                              setDialog("remove");
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="field-hint">
        Role changes may require the member to sign in again.
      </p>
      {dialog ? (
        <div className="system-dialog-backdrop">
          <section
            ref={dialogRef}
            tabIndex={-1}
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-dialog-title"
          >
            {dialog === "add" ? (
              <>
                <h2 id="team-dialog-title">Add member</h2>
                <form onSubmit={submitAdd}>
                  <label>
                    <span>Email</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  <label>
                    <span>Role</span>
                    <select
                      value={role}
                      onChange={(event) =>
                        setRole(
                          event.target.value as
                            "admin" | "accountant" | "viewer",
                        )
                      }
                    >
                      <option value="admin">Admin</option>
                      <option value="accountant">Accountant</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </label>
                  <p className="field-hint">
                    The person must already have an account.
                  </p>
                  <div className="system-dialog-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setDialog(null)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary-button">
                      Add member
                    </button>
                  </div>
                </form>
              </>
            ) : null}
            {dialog === "role" ? (
              <>
                <h2 id="team-dialog-title">Change role</h2>
                <label>
                  <span>Role</span>
                  <select
                    value={role}
                    onChange={(event) =>
                      setRole(
                        event.target.value as "admin" | "accountant" | "viewer",
                      )
                    }
                  >
                    <option value="admin">Admin</option>
                    <option value="accountant">Accountant</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </label>
                <div className="system-dialog-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setDialog(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      if (selected)
                        setMembers((current) =>
                          current.map((member) =>
                            member.id === selected.id
                              ? { ...member, role }
                              : member,
                          ),
                        );
                      setDialog(null);
                    }}
                  >
                    Confirm role
                  </button>
                </div>
              </>
            ) : null}
            {dialog === "remove" ? (
              <>
                <h2 id="team-dialog-title">Remove member?</h2>
                <p>The member will lose access to this company.</p>
                <div className="system-dialog-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setDialog(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => {
                      if (selected)
                        setMembers((current) =>
                          current.filter((member) => member.id !== selected.id),
                        );
                      setDialog(null);
                    }}
                  >
                    Remove member
                  </button>
                </div>
              </>
            ) : null}
            {dialog === "reset" ? (
              <>
                <h2 id="team-dialog-title">Reset password?</h2>
                <p>
                  A temporary password will be emailed to this member, their
                  sessions will end, and they must choose a new password at next
                  sign-in.
                </p>
                <div className="system-dialog-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setDialog(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setDialog(null)}
                  >
                    Reset password
                  </button>
                </div>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}

const roles = [
  {
    name: "Owner",
    permissions: [
      "company.manage",
      "members.manage",
      "party.manage",
      "product.manage",
      "master.manage",
      "data_exchange.manage",
    ],
  },
  {
    name: "Admin",
    permissions: [
      "company.view",
      "members.manage",
      "party.manage",
      "product.manage",
      "master.manage",
      "data_exchange.manage",
    ],
  },
  {
    name: "Accountant",
    permissions: [
      "party.view",
      "party.manage",
      "product.view",
      "product.manage",
      "accounting.view",
      "sales.view",
    ],
  },
  {
    name: "Viewer",
    permissions: [
      "party.view",
      "product.view",
      "master.view",
      "data_exchange.view",
    ],
  },
];

export function RolesPage() {
  const [search, setSearch] = useState("");
  const filtered = roles.filter(
    (role) =>
      role.name.toLowerCase().includes(search.toLowerCase()) ||
      role.permissions.some((permission) =>
        permission.includes(search.toLowerCase()),
      ),
  );
  return (
    <section className="masters-page">
      <header className="page-header">
        <p className="eyebrow">Admin</p>
        <h1 tabIndex={-1}>Roles</h1>
      </header>
      <label className="search-field">
        <span>Search roles or permissions</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {filtered.map((role) => (
        <article className="panel role-card" key={role.name}>
          <h2>{role.name}</h2>
          <ul>
            {role.permissions.map((permission) => (
              <li key={permission}>
                <code>{permission}</code>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
