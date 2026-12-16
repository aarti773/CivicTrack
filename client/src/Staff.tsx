import { levels } from "../../shared/domain";
import { useEffect, useState } from "react";
import { Account, api, fields, failure, toast } from "./api";
import type { Issue } from "./Reports";
import { upload } from "./ReportFields";
export type Unit = {
  _id: string;
  name: string;
  workload: number;
  officers: { _id: string; name: string }[];
};
export function Staff({
  units,
  refresh,
  mailEnabled,
  revision,
}: {
  units: Unit[];
  refresh: () => void;
  mailEnabled: boolean;
  revision: number;
}) {
  const [users, set] = useState<Account[]>([]),
    [totalUsers, countUsers] = useState(0),
    [page, go] = useState(1),
    [email, search] = useState(""),
    [version, update] = useState(0),
    [auditOpen, openAudit] = useState(false),
    [hasNext, nextAvailable] = useState(false),
    [logs, log] = useState<
      {
        _id: string;
        action: string;
        description?: string;
        createdAt: string;
        targetName: string;
        actorName: string;
      }[]
    >(),
    [auditPage, move] = useState(1);
  useEffect(() => {
    let current = true;
    api
      .get("/admin/users", { params: { page, email: email || undefined } })
      .then((r) => {
        if (current) {
          set(r.data.users);
          countUsers(r.data.total);
        }
      })
      .catch((e) => {
        if (current) failure(e);
      });
    return () => {
      current = false;
    };
  }, [page, email, version]);
  useEffect(() => {
    if (!auditOpen) return;
    const controller = new AbortController();
    log(undefined);
    api
      .get("/admin/audit", {
        params: { page: auditPage },
        signal: controller.signal,
      })
      .then((r) => {
        log(r.data);
        nextAvailable(r.headers["x-has-next"] === "true");
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          log([]);
          nextAvailable(false);
          failure(error);
        }
      });
    return () => controller.abort();
  }, [auditOpen, auditPage, revision]);
  return (
    <section>
      <details>
        <summary>Departments and accounts</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            try {
              await api.post("/admin/departments", fields(f));
              f.reset();
              refresh();
              toast("Department created");
            } catch (e) {
              failure(e);
            }
          }}
        >
          <label>
            New department
            <input name="name" required />
          </label>
          <button>Create department</button>
        </form>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(1);
            search(String(fields(e.currentTarget).email));
          }}
        >
          <label>
            Exact account email
            <input type="email" name="email" />
          </label>
          <button>Search accounts</button>
        </form>
        {users.map((u) => (
          <form
            className="account-access"
            key={u._id + version}
            onSubmit={async (e) => {
              e.preventDefault();
              const data = fields(e.currentTarget);
              try {
                await api.patch("/admin/users/" + u._id, {
                  department: data.department || undefined,
                  disabled: !!data.disabled,
                });
                update((n) => n + 1);
                refresh();
                toast("Account updated");
              } catch (e) {
                failure(e);
              }
            }}
          >
            <b>
              {u.name} · {u.role}
            </b>
            <p>
              {u.email}
              {mailEnabled &&
                (u.verified ? " · Email verified" : " · Email unverified")}
            </p>
            {u.demo && <small>Shared demo login</small>}
            {u.role !== "Admin" && !u.demo && (
              <>
                {u.role === "Officer" && (
                  <p>Officer reference · {u._id.slice(-6)}</p>
                )}
                <label>
                  Role and department
                  <select
                    key={units.length}
                    name="department"
                    defaultValue={u.department ?? ""}
                    disabled={
                      !!u.department &&
                      !units.some((d) => d._id === u.department)
                    }
                  >
                    <option value="">Citizen</option>
                    {units.map((d) => (
                      <option key={d._id} value={d._id}>
                        Officer · {d.name} · {d.workload} active
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    name="disabled"
                    type="checkbox"
                    defaultChecked={u.disabled}
                  />{" "}
                  Disable account{" "}
                </label>
                <button
                  disabled={
                    !!u.department && !units.some((d) => d._id === u.department)
                  }
                >
                  Save access
                </button>
              </>
            )}
          </form>
        ))}
        {email && !users.length && <p>No matching account.</p>}
        {totalUsers > 20 && (
          <>
            <button disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </button>{" "}
            <button
              disabled={page * 20 >= totalUsers}
              onClick={() => go(page + 1)}
            >
              Next
            </button>
          </>
        )}
      </details>
      <details
        onToggle={(e) => {
          openAudit(e.currentTarget.open);
        }}
      >
        <summary>Audit history</summary>
        {!logs && <p>Loading history…</p>}
        {logs?.length === 0 && <p>No activity to show.</p>}
        <ol className="audit-list">
          {logs?.map((l) => (
            <li key={l._id}>
              <div>
                <strong>
                  {l.action === "Create department"
                    ? "Department created"
                    : l.action === "Admin provisioned by operator"
                      ? "Admin access granted"
                      : l.action}
                </strong>
                {l.targetName}
                {l.description && <p>{l.description}</p>}
                <span>By {l.actorName}</span>
              </div>
              <time dateTime={l.createdAt}>
                {new Date(l.createdAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            </li>
          ))}
        </ol>
        {(auditPage > 1 || hasNext) && (
          <>
            <button
              disabled={auditPage === 1 || !logs}
              onClick={() => move(auditPage - 1)}
            >
              Previous
            </button>{" "}
            <button
              disabled={!hasNext || !logs}
              onClick={() => move(auditPage + 1)}
            >
              Next
            </button>
          </>
        )}
      </details>
    </section>
  );
}
export function Actions({
  item,
  user,
  units,
  reload,
}: {
  item: Issue;
  user: Account;
  units: Unit[];
  reload: () => void;
}) {
  const admin = user.role === "Admin",
    staff = user.role !== "Citizen",
    s = item.status;
  const [busy, wait] = useState(false);
  const [department, chooseDepartment] = useState(
    item.department ?? item.routing?.department ?? "",
  );
  const officers =
    units.find((unit) => unit._id === department)?.officers ?? [];
  const pending = item.appeals?.find((a) => a.decision === "Pending");
  const choices = [
    admin && !!pending && "Review",
    admin && !["Resolved", "Merged"].includes(s) && "Priority",
    admin && s === "Reported" && "Verify",
    admin && ["Verified", "Assigned", "In progress"].includes(s) && "Assign",
    staff && s === "Assigned" && "Start",
    staff && s === "In progress" && "Proof",
    !staff && !pending && s === "Awaiting confirmation" && "Confirm",
    !staff &&
      !pending &&
      ["Resolved", "Awaiting confirmation"].includes(s) &&
      "Reopen",
    admin &&
      !["Merged", "Resolved", "Awaiting confirmation"].includes(s) &&
      "Deadline",
    admin && !pending && !["Resolved", "Merged"].includes(s) && "Merge",
    staff && "Note",
  ].filter((v): v is string => !!v);
  return (
    <>
      {item.notes?.map((n, i) => (
        <p key={i}>Internal · {n.text}</p>
      ))}
      {choices.map((action) => (
        <details key={action}>
          <summary>
            {action === "Reopen"
              ? "Request reopening"
              : action === "Review"
                ? "Review appeal"
                : action === "Priority"
                  ? "Override priority"
                  : action}
          </summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const { files, officer, due, ...rest } = fields(f);
              wait(true);
              try {
                await api.post("/complaints/" + item.tracking + "/actions", {
                  action,
                  ...rest,
                  ...(action === "Priority"
                    ? { level: rest.level || null }
                    : {}),
                  officer: officer || undefined,
                  due: due ? new Date(String(due)).toISOString() : undefined,
                  photos: files ? await upload(f) : undefined,
                });
                reload();
                toast("Report updated");
              } catch (e) {
                failure(e);
              } finally {
                wait(false);
              }
            }}
          >
            {action === "Priority" && (
              <label>
                Effective priority
                <select name="level" defaultValue={item.priorityOverride ?? ""}>
                  <option value="">Use suggested priority</option>
                  {levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            )}
            {action === "Review" && (
              <>
                <p>
                  Approval starts a new SLA period. Earlier deadlines and
                  escalations stay in the history.
                </p>
                <input type="hidden" name="request" value={pending?._id} />
                <label>
                  Decision
                  <select required name="decision" defaultValue="">
                    <option value="">Choose a decision</option>
                    <option>Approved</option>
                    <option>Denied</option>
                  </select>
                </label>
              </>
            )}
            {action === "Assign" && (
              <>
                <p>{item.routing?.reason}</p>
                <p>
                  Current ward {item.ward} · Suggested ward {item.routing?.ward}{" "}
                  ·{" "}
                  {units.find((d) => d._id === item.routing?.department)
                    ?.name ?? "Select department"}
                </p>
                <label>
                  Assigned ward
                  <input
                    name="ward"
                    required
                    pattern="[0-9]{1,4}"
                    defaultValue={
                      item.department
                        ? item.ward
                        : (item.routing?.ward ?? item.ward)
                    }
                  />
                </label>
                <label>
                  Department
                  <select
                    key={units.length}
                    name="department"
                    required
                    value={department}
                    onChange={(event) => chooseDepartment(event.target.value)}
                  >
                    <option value="">Select department</option>
                    {units.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name} · {d.workload} active
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Officer (optional)
                  <select
                    key={department + ":" + officers.length}
                    name="officer"
                    defaultValue={
                      department === item.department ? (item.officer ?? "") : ""
                    }
                    disabled={!department}
                  >
                    <option value="">Department queue</option>
                    {officers.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name} · {o._id.slice(-6)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {action === "Merge" && (
              <label>
                Older tracking ID within 150 m<input required name="target" />
              </label>
            )}
            {action === "Deadline" && (
              <label>
                Local deadline
                <input required type="datetime-local" name="due" />
              </label>
            )}
            {action === "Proof" && (
              <label>
                Resolution photos
                <input
                  required
                  type="file"
                  name="files"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                />
              </label>
            )}
            {["Proof", "Note", "Reopen", "Priority", "Review"].includes(
              action,
            ) && (
              <label>
                {["Reopen", "Priority", "Review"].includes(action)
                  ? "Reason"
                  : "Remarks"}
                <textarea name="remarks" required minLength={3} />
              </label>
            )}
            <button disabled={busy}>
              {action === "Confirm"
                ? "Confirm resolution"
                : action === "Reopen"
                  ? "Send request"
                  : action === "Review"
                    ? "Save decision"
                    : action}
            </button>
          </form>
        </details>
      ))}
    </>
  );
}
