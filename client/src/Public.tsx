import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { MapView, Point } from "./Map";
import { Picker } from "./ReportFields";
import { api, failure, fields } from "./api";
import { categories, states } from "../../shared/domain";
type Data = {
  stats: {
    total: number;
    resolved: number;
    pending: number;
    overdue: number;
    hours: number | null;
  }[];
  trend: { _id: string; pending: number; overdue: number }[];
  wards: { _id: string; count: number }[];
  cells: { _id: Point; count: number }[];
};
export default function Public({ demo }: { demo: boolean }) {
  const [data, set] = useState<Data>(),
    [filters, apply] = useState({}),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail(false);
    api
      .get(demo ? "/public/demo" : "/public", { params: filters })
      .then((r) => {
        if (live) set(r.data);
      })
      .catch((e) => {
        if (live) {
          fail(true);
          failure(e);
        }
      });
    return () => {
      live = false;
    };
  }, [filters, demo]);
  const s = data?.stats[0];
  return (
    <>
      <small>PUBLIC DASHBOARD</small>
      <h1>Neighbourhood performance</h1>
      {demo && <p>Demo account · All charts use sample reports.</p>}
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
        <label>
          From
          <input type="date" name="from" />
        </label>
        <label>
          Through
          <input type="date" name="to" />
        </label>
        <label>
          Ward number
          <input name="ward" className="max-w-28" pattern="[0-9]{1,4}" />
        </label>
        <Picker name="category" options={categories} empty="All" />
        <Picker name="status" options={states} empty="All" />
        <button>Apply</button>
        <button type="reset" className="link" onClick={() => apply({})}>
          Clear filters
        </button>
      </form>
      {error ? (
        "Unable to load statistics."
      ) : !data ? (
        "Loading…"
      ) : !s ? (
        <section>No matching reports.</section>
      ) : (
        <>
          <div className="totals">
            {Object.entries({
              Reports: s.total,
              Pending: s.pending,
              Overdue: s.overdue,
              Resolved: s.resolved,
              "Resolution rate": Math.round((100 * s.resolved) / s.total) + "%",
              "Mean resolution":
                s.hours === null ? "—" : s.hours.toFixed(1) + " h",
            }).map(([key, v]) => (
              <section className="grow" key={key}>
                {key}
                <h2>{v}</h2>
              </section>
            ))}
          </div>
          <section>
            <h2>Open reports by submission month</h2>
            <p>
              Current backlog from the latest 12 matching months. Overdue
              reports are included in pending.
            </p>
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={data.trend}>
                <XAxis dataKey="_id" stroke="currentColor" />
                <YAxis allowDecimals={false} stroke="currentColor" />
                <Tooltip
                  contentStyle={{
                    color: "var(--ink)",
                    background: "var(--paper)",
                    borderColor: "var(--line)",
                  }}
                />
                <Legend />
                <Bar dataKey="pending" fill="var(--chart-blue)" />
                <Bar dataKey="overdue" fill="var(--rust)" />
              </BarChart>
            </ResponsiveContainer>
          </section>
          <div className="grid2">
            <section>
              <h2>Report clusters</h2>
              <p>
                Approximate areas with at least three reports. Select a marker
                to see its count.
              </p>
              {data.cells.length ? (
                <MapView
                  points={data.cells.map((c) => c._id)}
                  counts={data.cells.map((c) => c.count)}
                />
              ) : (
                <p>No qualifying areas.</p>
              )}
            </section>
            <section>
              <h2>Reports by ward</h2>
              {data.wards.map((w) => (
                <div className="row" key={w._id}>
                  Ward {w._id}
                  <progress
                    aria-label={"Reports in ward " + w._id}
                    max={s.total}
                    value={w.count}
                  />{" "}
                  {w.count}
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </>
  );
}
