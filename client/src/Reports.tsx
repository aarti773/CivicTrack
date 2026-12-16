import { Following } from "./Following";
import { Inbox, Rules } from "./Inbox";
import { useState, useEffect } from "react";
import { Actions, Staff, Unit } from "./Staff";
import {
  categories,
  states,
  levels,
  Status,
  impacts,
  areas,
} from "../../shared/domain";
import { api, fields, failure, toast, Account } from "./api";
import { MapView, Point } from "./Map";
export type Issue = {
  priority: {
    score: number;
    level: string;
    suggested: string;
    factors: { label: string; points: number }[];
  };
  priorityOverride?: string;
  appeals?: {
    _id: string;
    reason: string;
    decision: string;
    response?: string;
    requestedAt: string;
    reviewedAt?: string;
    from: string;
  }[];
  tracking: string;
  ward: string;
  status: Status;
  category: string;
  severity: string;
  anonymous: boolean;
  description: string;
  due: string;
  photos: string[];
  location: { coordinates: Point };
  timeline: { at: string; status: string; remarks: string; photos: string[] }[];
  notes: { text: string }[];
  escalations: string[];
  mergedInto?: string;
};
import { Submit } from "./ReportForm";
import { Picker, Photos } from "./ReportFields";
export function Reports({ user }: { user: Account }) {
  const [creating, create] = useState(false),
    [list, set] = useState<Issue[]>(),
    [page, go] = useState(1),
    [total, count] = useState(0),
    [revision, refresh] = useState(0);
  const [units, setUnits] = useState<Unit[]>([]),
    [params, filter] = useState({}),
    [stats, summary] = useState<Record<string, number>>({});
  useEffect(() => {
    if (user.role === "Admin")
      api
        .get("/admin/departments")
        .then((r) => setUnits(r.data))
        .catch(failure);
  }, [revision]);
  function reload() {
    refresh((n) => n + 1);
  }
  useEffect(() => {
    let live = true;
    set(undefined);
    api
      .get("/complaints", { params: { page, ...params } })
      .then((r) => {
        if (live) {
          set(r.data.items);
          count(r.data.total);
          summary({
            ...Object.fromEntries(
              r.data.counts.map((v: { _id: string; n: number }) => [
                v._id,
                v.n,
              ]),
            ),
            overdue: r.data.overdue,
          });
        }
      })
      .catch((e) => {
        if (live) {
          failure(e);
          set([]);
        }
      });
    return () => {
      live = false;
    };
  }, [page, revision, params]);
  return (
    <>
      <h1>{user.role === "Citizen" ? "My reports" : "Service desk"}</h1>
      {user.role === "Citizen" && (
        <button onClick={() => create(!creating)}>
          {creating ? "Cancel" : "+ Report issue"}
        </button>
      )}
      <Inbox revision={revision} />
      {user.role === "Citizen" && <Following />}
      {user.role === "Admin" && <Rules />}
      {user.role === "Admin" && <Staff units={units} refresh={reload} />}
      {user.role !== "Citizen" && (
        <div className="row">
          {Object.entries({
            Total: states.reduce((n, s) => n + (stats[s] || 0), 0),
            Pending:
              (stats.Reported || 0) +
              (stats.Verified || 0) +
              (stats.Assigned || 0),
            "In progress": stats["In progress"],
            Overdue: stats.overdue,
            Resolved: stats.Resolved,
          }).map(([k, v]) => (
            <section className="grow" key={k}>
              {k}
              <h2>{v || 0}</h2>
            </section>
          ))}
        </div>
      )}
      <details>
        <summary>Find reports</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(1);
            filter(
              Object.fromEntries(
                Object.entries(fields(e.currentTarget)).filter(([, v]) => v),
              ),
            );
          }}
        >
          <label>
            Tracking ID
            <input name="tracking" />
          </label>
          <label>
            Ward
            <input name="ward" />
          </label>
          <Picker name="category" options={categories} empty="All" />
          <Picker name="status" options={states} empty="All" />
          <Picker name="sort" options={["newest", "oldest"]} />
          <button>Filter</button>
        </form>
      </details>
      {creating && (
        <Submit
          done={() => {
            create(false);
            go(1);
            reload();
          }}
        />
      )}
      {!list ? (
        " Loading…"
      ) : !list.length ? (
        <section>No reports found.</section>
      ) : (
        list.map((item) => (
          <article key={item.tracking}>
            <small>
              {item.tracking} · {item.status}
            </small>
            {item.status === "Awaiting confirmation" && (
              <p>
                Review the latest photo and remarks in the history before
                confirming.
              </p>
            )}
            <h2>
              {item.category} · {item.ward}
            </h2>
            <b>
              {item.severity} {item.anonymous ? "· Anonymous" : ""}
            </b>
            <p>{item.description}</p>
            <details>
              <summary>
                Priority · {item.priority.level}{" "}
                {item.priorityOverride ? "(admin override)" : ""} ·{" "}
                {item.priority.score}/100
              </summary>
              <p>Suggested level · {item.priority.suggested}</p>
              {item.priority.factors.map((f) => (
                <p key={f.label}>
                  {f.label} +{f.points}
                </p>
              ))}
              <p>
                Medium starts at 25, High at 50 and Critical at 75. Age adds 3
                per day up to 15.
              </p>
            </details>
            {item.appeals?.map((a) => (
              <section key={a._id}>
                <b>Reopening · {a.decision}</b>
                <p>
                  {new Date(a.requestedAt).toLocaleString()} · {a.from} ·{" "}
                  {a.reason}
                </p>
                {a.reviewedAt && (
                  <p>
                    {new Date(a.reviewedAt).toLocaleString()} · {a.response}
                  </p>
                )}
              </section>
            ))}
            <p>
              {item.mergedInto
                ? "Merged into " + item.mergedInto
                : item.status === "Resolved"
                  ? "Resolved"
                  : Math.ceil(
                      Math.abs(Date.parse(item.due) - Date.now()) / 3600000,
                    ) +
                    " h " +
                    (Date.parse(item.due) < Date.now()
                      ? "overdue"
                      : "remaining")}{" "}
              · {item.escalations.length} escalations
            </p>
            <Photos ids={item.photos} />
            <details>
              <summary>Location and history</summary>
              <MapView
                points={[
                  [item.location.coordinates[1], item.location.coordinates[0]],
                ]}
              />
              {item.timeline.map((event, i) => (
                <div key={i}>
                  <b>{event.status}</b> · {new Date(event.at).toLocaleString()}{" "}
                  {event.remarks}
                  <Photos ids={event.photos} />
                </div>
              ))}
            </details>
            <Actions item={item} user={user} units={units} reload={reload} />
          </article>
        ))
      )}
      <div className="row">
        <button disabled={page === 1} onClick={() => go(page - 1)}>
          Previous
        </button>
        {total} {total === 1 ? "report" : "reports"}
        <button disabled={page * 10 >= total} onClick={() => go(page + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
