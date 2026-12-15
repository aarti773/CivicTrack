import { useState, useEffect } from "react";
import { Actions, Staff, Unit } from "./Staff";
import { categories, states, levels, Status } from "../../shared/domain";
import { api, fields, failure, toast, Account } from "./api";
import { MapView, Point } from "./Map";
export type Issue = {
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
export async function upload(form: HTMLFormElement) {
  const files = Array.from(
    (form.elements.namedItem("files") as HTMLInputElement).files || [],
  );
  if (files.length > 3 || files.some((f) => f.size > 5242880))
    throw Error("Choose up to three photos of at most 5 MB each");
  return Promise.all(
    files.map(async (photo) => {
      const data = new FormData();
      data.append("photo", photo);
      return (await api.post("/images", data)).data.key as string;
    }),
  );
}
export function Photos({ ids }: { ids: string[] }) {
  return (
    <div className="row">
      {ids.map((id) => (
        <a
          key={id}
          target="_blank"
          rel="noreferrer"
          href={api.defaults.baseURL + "/images/" + id}
        >
          <img
            alt="Issue evidence"
            className="w-28 rounded-lg"
            src={api.defaults.baseURL + "/images/" + id}
          />
        </a>
      ))}
    </div>
  );
}
export function Picker({
  name,
  options,
  empty,
}: {
  name: string;
  options: readonly string[];
  empty?: string;
}) {
  return (
    <label className="capitalize">
      {name}
      <select name={name}>
        {empty && <option value="">{empty}</option>}
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Submit({ done }: { done: () => void }) {
  const [point, set] = useState<Point>(),
    [coords, edit] = useState(["", ""]);
  function locate(p: Point) {
    set(p);
    edit(p.map(String));
  }
  const [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const { files, anonymous, ...rest } = fields(form);
        if (!point) return void toast("Choose a location");
        wait(true);
        try {
          const result = await api.post("/complaints", {
            ...rest,
            anonymous: !!anonymous,
            lat: point[0],
            lng: point[1],
            photos: await upload(form),
          });
          toast("Report submitted · " + result.data.tracking);
          done();
        } catch (e) {
          failure(e);
        } finally {
          wait(false);
        }
      }}
    >
      <h2>Report a local issue</h2>
      <div className="grid2">
        <div>
          <Picker name="category" options={categories} />
          <Picker name="severity" options={levels} />
          <label>
            Ward number
            <input required name="ward" pattern="[0-9]{1,4}" maxLength={4} />
          </label>
          <label>
            Description
            <textarea
              required
              name="description"
              minLength={10}
              maxLength={2000}
            />
          </label>
          <label>
            Photos · up to 3, 5 MB each
            <input
              type="file"
              name="files"
              accept="image/png,image/jpeg,image/webp"
              multiple
            />
          </label>
          <label>
            <input type="checkbox" name="anonymous" /> Hide my name from staff
          </label>
          <p>
            We retain your account link for tracking. Avoid identifying details
            in descriptions and photos.
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() =>
              navigator.geolocation?.getCurrentPosition(
                (p) => locate([p.coords.latitude, p.coords.longitude]),
                () => toast("Choose a point on the map"),
              )
            }
          >
            Use my location
          </button>
          <MapView points={point ? [point] : []} select={locate} />
          <p>Click the map or enter coordinates.</p>
          {["Latitude", "Longitude"].map((x, i) => (
            <label key={x}>
              {x}
              <input
                type="number"
                step="any"
                min={i ? -180 : -90}
                max={i ? 180 : 90}
                required
                value={coords[i]}
                onChange={(e) => {
                  const next = [...coords];
                  next[i] = e.target.value;
                  edit(next);
                  const a = Number(next[0]),
                    b = Number(next[1]);
                  set(
                    next.every(Boolean) &&
                      Math.abs(a) <= 90 &&
                      Math.abs(b) <= 180
                      ? [a, b]
                      : undefined,
                  );
                }}
              />
            </label>
          ))}
        </div>
      </div>
      <button disabled={busy}>{busy ? "Submitting…" : "Submit report"}</button>
    </form>
  );
}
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
        {total} reports
        <button disabled={page * 10 >= total} onClick={() => go(page + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
