import { useState, useEffect } from "react";
import { api, fields, failure, toast } from "./api";
import type { Unit } from "./Staff";
import { MapView, Point } from "./Map";
import { categories } from "../../shared/domain";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";

export default function DepartmentsPanel({
  units,
  reload,
  revision,
}: {
  units: Unit[];
  reload: () => void;
  revision: number;
}) {
  return (
    <>
      <ServiceAreas units={units} reload={reload} />
      <Performance units={units} revision={revision} />
    </>
  );
}
type Area = {
  _id: string;
  category: string;
  ward: string;
  department: string;
  lat: number;
  lng: number;
  meters: number;
};
type Metric = {
  _id: string;
  name: string;
  hours: number | null;
  pending: number;
  overdue: number;
  resolved: number;
  compliance: number | null;
  onTime: number;
  reopened: number;
};
function Departments({ units, all = false }: { units: Unit[]; all?: boolean }) {
  return (
    <label>
      Department
      <select name="department" required={!all}>
        <option value="">
          {all ? "All departments" : "Select department"}
        </option>
        {units.map((d) => (
          <option key={d._id} value={d._id}>
            {d.name} · {d.workload} active
          </option>
        ))}
      </select>
    </label>
  );
}
export function ServiceAreas({
  units,
  reload,
}: {
  units: Unit[];
  reload: () => void;
}) {
  const [areas, set] = useState<Area[]>([]),
    [point, locate] = useState<Point>(),
    [version, refresh] = useState(0);
  useEffect(() => {
    api
      .get("/admin/areas")
      .then((r) => set(r.data))
      .catch(failure);
  }, [version]);
  function changed() {
    refresh((v) => v + 1);
    reload();
    toast("Routing rules updated");
  }
  return (
    <details>
      <summary>Service areas and routing</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const { meters, ...values } = fields(e.currentTarget);
          if (!point) return void toast("Select the service centre on the map");
          try {
            await api.put("/admin/areas", {
              ...values,
              meters: Number(meters),
              lat: point[0],
              lng: point[1],
            });
            changed();
          } catch (e) {
            failure(e);
          }
        }}
      >
        <p>
          Choose a centre and service radius. Saving replaces the rule for that
          category and ward. Suggestions never assign work automatically.
        </p>
        <div className="grid2">
          <div>
            <Departments units={units} />
            <label>
              Service category
              <select name="category">
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Service ward
              <input required name="ward" pattern="[0-9]{1,4}" />
            </label>
            <label>
              Radius in metres
              <input
                name="meters"
                type="number"
                min="50"
                max="50000"
                defaultValue="1000"
                required
              />
            </label>
          </div>
          <div>
            <MapView points={point ? [point] : []} select={locate} />
            {point
              ? point.map((p) => p.toFixed(5)).join(", ")
              : "Click the map to set the centre."}
          </div>
        </div>
        <button disabled={!point || !units.length}>Save service area</button>
      </form>
      {!areas.length && <p>No service areas configured.</p>}
      {areas.map((a) => (
        <p key={a._id}>
          {a.category} · Ward {a.ward} ·{" "}
          {units.find((d) => d._id === a.department)?.name} · {a.meters} m
          around {a.lat.toFixed(4)}, {a.lng.toFixed(4)}
          <button
            className="link"
            onClick={async () => {
              try {
                await api.delete("/admin/areas/" + a._id);
                changed();
              } catch (e) {
                failure(e);
              }
            }}
          >
            Remove
          </button>
        </p>
      ))}
    </details>
  );
}
const columns = [
  "Department",
  "Pending",
  "Overdue",
  "Reopened",
  "Resolved",
  "Mean resolution",
  "SLA compliance",
];
export function Performance({
  units,
  revision,
}: {
  units: Unit[];
  revision: number;
}) {
  const [filters, apply] = useState({}),
    [rows, set] = useState<Metric[]>(),
    [failed, fail] = useState(false),
    [open, toggle] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    set(undefined);
    fail(false);
    api
      .get("/admin/performance", { params: filters })
      .then((r) => {
        if (live) set(r.data);
      })
      .catch((e) => {
        if (live) {
          failure(e);
          fail(true);
        }
      });
    return () => {
      live = false;
    };
  }, [filters, revision, open]);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Department performance</summary>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          apply(
            Object.fromEntries(
              Object.entries(fields(e.currentTarget)).filter(([, v]) => v),
            ),
          );
        }}
      >
        <Departments units={units} all />
        <label>
          Ward number
          <input name="ward" pattern="[0-9]{1,4}" className="max-w-28" />
        </label>
        <label>
          Submitted from
          <input name="from" type="date" />
        </label>
        <label>
          Through
          <input name="to" type="date" />
        </label>
        <button>Apply filters</button>
        <button type="reset" className="link" onClick={() => apply({})}>
          Clear filters
        </button>
      </form>
      {open &&
        (failed ? (
          <p>Unable to load metrics.</p>
        ) : !rows ? (
          <p>Loading…</p>
        ) : !rows.length ? (
          <p>No assigned reports match.</p>
        ) : (
          <>
            <p>
              Current department and ward, selected by UTC submission date.
              Overdue counts are part of pending. Reopened counts include each
              report once.
            </p>
            <div className="grid2">
              {(["work", "sla"] as const).map((kind) => (
                <section key={kind}>
                  <h3>
                    {kind === "work"
                      ? "Workload and reopenings"
                      : "Resolved within SLA (%)"}
                  </h3>
                  {kind === "sla" && !rows.some((r) => r.resolved) ? (
                    <p>No resolutions yet.</p>
                  ) : (
                    <ResponsiveContainer
                      width="100%"
                      height={Math.max(rows.length * 62 + 90, 220)}
                    >
                      <BarChart layout="vertical" data={rows}>
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          domain={kind === "sla" ? [0, 100] : [0, "auto"]}
                          stroke="currentColor"
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={88}
                          stroke="currentColor"
                          tick={{ fontSize: 12 }}
                        />
                        <Tooltip
                          contentStyle={{
                            color: "var(--ink)",
                            background: "var(--paper)",
                            borderColor: "var(--line)",
                          }}
                        />
                        <Legend />
                        {kind === "work" ? (
                          <>
                            <Bar dataKey="pending" fill="var(--chart-blue)" />
                            <Bar dataKey="overdue" fill="var(--rust)" />
                            <Bar dataKey="reopened" fill="var(--chart-gold)" />
                          </>
                        ) : (
                          <Bar dataKey="compliance" fill="var(--chart-blue)" />
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </section>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="metrics-table w-full text-left">
                <thead>
                  <tr>
                    {columns.map((h) => (
                      <th className="p-2" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id}>
                      {[
                        r.name,
                        r.pending,
                        r.overdue,
                        r.reopened,
                        r.resolved,
                        r.hours === null ? "—" : r.hours + " h",
                        r.compliance === null
                          ? "—"
                          : r.compliance +
                            "% (" +
                            r.onTime +
                            "/" +
                            r.resolved +
                            ")",
                      ].map((v, i) => (
                        <td data-label={columns[i]} className="p-2" key={i}>
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Mean time runs from submission to final confirmation. SLA
              compliance is the share of resolved reports confirmed on time
              without missing an earlier deadline.
            </p>
          </>
        ))}
    </details>
  );
}
