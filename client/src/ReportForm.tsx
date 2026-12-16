import { useState, useEffect } from "react";
import { api, fields, failure, toast } from "./api";
import { MapView, Point } from "./Map";
import {
  categories,
  levels,
  impacts,
  areas,
  radius,
} from "../../shared/domain";
import { Picker, upload } from "./ReportFields";
export function Submit({ done }: { done: () => void }) {
  const [category, choose] = useState<string>(categories[0]),
    [matches, suggest] = useState<{ tracking: string; status: string }[]>([]);
  const [point, set] = useState<Point>(),
    [coords, edit] = useState(["", ""]);
  function locate(p: Point) {
    set(p);
    edit(p.map(String));
  }
  const [busy, wait] = useState(false);
  useEffect(() => {
    let live = true;
    suggest([]);
    const timer = setTimeout(() => {
      if (point)
        api
          .post("/complaints/nearby", {
            lat: point[0],
            lng: point[1],
            category,
          })
          .then((r) => {
            if (live) suggest(r.data);
          })
          .catch((e) => {
            if (live) failure(e);
          });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [point, category]);
  return (
    <form
      onChange={(e) => {
        const el = e.target;
        if (el instanceof HTMLSelectElement && el.name === "category")
          choose(el.value);
      }}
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
            Public safety impact
            <select name="safety">
              {impacts.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Affected area
            <select name="area">
              {areas.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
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
              !navigator.geolocation
                ? toast(
                    "Location unavailable. Choose a map point or enter coordinates.",
                  )
                : navigator.geolocation.getCurrentPosition(
                    (p) => locate([p.coords.latitude, p.coords.longitude]),
                    () =>
                      toast(
                        "Could not get your location. Choose a map point or enter coordinates.",
                      ),
                    { timeout: 10000 },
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
      {!!matches.length && (
        <section>
          Possible duplicates · same category, active within {radius} m. You can
          still submit a separate issue.
          {matches.map((m) => (
            <p key={m.tracking}>
              {m.tracking} · {m.status}
            </p>
          ))}
        </section>
      )}
      <button disabled={busy}>{busy ? "Submitting…" : "Submit report"}</button>
    </form>
  );
}
