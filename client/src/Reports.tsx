import { lazy, Suspense } from "react";
const DepartmentsPanel = lazy(() => import("./Departments"));
import { Submit } from "./ReportForm";
import { Photos, Picker } from "./ReportFields";
import { Following } from "./Following";
import { Inbox, Rules } from "./Inbox";
import { DeleteReport, DeletedReports } from "./Removal";
import { useState, useEffect, useRef } from "react";
import { Actions, Staff, Unit } from "./Staff";
import {
  categories,
  states,
  levels,
  Status,
  active,
} from "../../shared/domain";
import { api, fields, failure, toast, Account } from "./api";
import { MapView, Point } from "./Map";
export type Issue = {
  department?: string;
  officer?: string;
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
    priorDue?: string;
    nextDue?: string;
    from: string;
  }[];
  routing?: { ward: string; department?: string; reason: string };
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
  timeline: {
    assignedTo?: string;
    ward?: string;
    officer?: string;
    assignedBy?: string;
    at: string;
    status: string;
    remarks: string;
    photos: string[];
  }[];
  notes: { text: string }[];
  escalations: string[];
  mergedInto?: string;
};
export function Reports({ user }: { user: Account }) {
  const searchForm = useRef<HTMLFormElement>(null);
  const [creating, create] = useState(false),
    [list, set] = useState<Issue[]>(),
    [loadError, setLoadError] = useState(false),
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
    setLoadError(false);
    api
      .get("/complaints", { params: { page, ...params } })
      .then((r) => {
        if (live) {
          const lastPage = Math.max(1, Math.ceil(r.data.total / 10));
          if (page > lastPage) {
            go(lastPage);
            return;
          }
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
          setLoadError(true);
        }
      });
    return () => {
      live = false;
    };
  }, [page, revision, params]);
  return (
    <>
      <div className="page-title">
        <h1>{user.role === "Citizen" ? "My reports" : "Service desk"}</h1>
        {user.role === "Citizen" && (
          <button onClick={() => create(!creating)}>
            {creating ? "Cancel" : "+ Report issue"}
          </button>
        )}
      </div>
      <Inbox revision={revision} />
      {user.role === "Citizen" && <Following />}
      {user.role === "Admin" && (
        <DeletedReports revision={revision} reload={reload} />
      )}
      {user.role === "Admin" && <Rules />}
      {user.role === "Admin" && (
        <>
          <Staff
            units={units}
            refresh={reload}
            mailEnabled={!!user.mailEnabled}
            revision={revision}
          />
          <Suspense fallback="Loading departments…">
            <DepartmentsPanel
              units={units}
              reload={reload}
              revision={revision}
            />
          </Suspense>
        </>
      )}
      {user.role !== "Citizen" && (
        <div className="totals">
          {Object.entries({
            Total: states.reduce((n, s) => n + (stats[s] || 0), 0),
            Pending: active.reduce((n, s) => n + (stats[s] || 0), 0),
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
          ref={searchForm}
          className="filters"
          onReset={() => {
            go(1);
            filter({});
          }}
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
            <input
              name="tracking"
              pattern="[Cc][Tt]-[a-fA-F0-9]{8}"
              placeholder="CT-1234ABCD"
              title="CT- followed by eight hexadecimal characters"
            />
          </label>
          <label>
            Ward
            <input name="ward" pattern="[0-9]{1,4}" />
          </label>
          <Picker name="category" options={categories} empty="All" />
          <Picker name="status" options={states} empty="All" />
          <Picker name="sort" options={["newest", "oldest"]} />
          <button>Filter</button>
          <button type="reset" className="link">
            Clear filters
          </button>
        </form>
      </details>
      {creating && (
        <Submit
          done={() => {
            create(false);
            searchForm.current?.reset();
            reload();
          }}
        />
      )}
      {loadError ? (
        <section role="alert">
          Could not load reports. <button onClick={reload}>Retry</button>
        </section>
      ) : !list ? (
        " Loading…"
      ) : !list.length ? (
        <section>
          {Object.keys(params).length ? (
            <>
              No reports match your filters.{" "}
              <button
                className="link"
                onClick={() => searchForm.current?.reset()}
              >
                Show all reports
              </button>
            </>
          ) : user.role === "Citizen" ? (
            "No reports yet. Select + Report issue to submit your first report."
          ) : (
            "No reports available."
          )}
        </section>
      ) : (
        list.map((item) => (
          <article key={item.tracking}>
            <small>
              {item.tracking} · {item.status}
            </small>
            {user.role === "Citizen" &&
              item.status === "Awaiting confirmation" &&
              !item.appeals?.some((a) => a.decision === "Pending") && (
                <p>
                  Review the latest photo and remarks in the history before
                  confirming.
                </p>
              )}
            <h2>
              {item.category} · Ward {item.ward}
            </h2>
            <b>
              Severity · {item.severity} {item.anonymous ? "· Anonymous" : ""}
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
                {a.priorDue && a.nextDue && (
                  <p>
                    Deadline changed from{" "}
                    {new Date(a.priorDue).toLocaleString()} to{" "}
                    {new Date(a.nextDue).toLocaleString()}
                  </p>
                )}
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
              · {item.escalations.length}{" "}
              {item.escalations.length === 1 ? "escalation" : "escalations"}
            </p>
            <Photos ids={item.photos} />
            <details>
              <summary>Location and history</summary>
              <p>Deadline · {new Date(item.due).toLocaleString()}</p>
              <MapView
                points={[
                  [item.location.coordinates[1], item.location.coordinates[0]],
                ]}
              />
              {item.timeline.map((event, i) => (
                <div key={i}>
                  <b>{event.status}</b> · {new Date(event.at).toLocaleString()}{" "}
                  {event.assignedTo && (
                    <p>
                      {event.assignedTo} · Ward {event.ward}{" "}
                      {event.officer && " · Officer " + event.officer}{" "}
                      {event.assignedBy && " · Assigned by " + event.assignedBy}
                    </p>
                  )}
                  {event.remarks}
                  <Photos ids={event.photos} />
                </div>
              ))}
            </details>
            <Actions
              key={revision}
              item={item}
              user={user}
              units={units}
              reload={reload}
            />
            {(user.role === "Admin" ||
              (user.role === "Citizen" && item.status === "Reported")) &&
              !item.mergedInto &&
              !item.appeals?.some((a) => a.decision === "Pending") && (
                <DeleteReport item={item} reload={reload} />
              )}
          </article>
        ))
      )}
      {list && total > 10 && (
        <div className="row">
          <button disabled={page === 1} onClick={() => go(page - 1)}>
            Previous
          </button>
          Page {page} of {Math.ceil(total / 10)} · {total} reports
          <button disabled={page * 10 >= total} onClick={() => go(page + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  );
}
