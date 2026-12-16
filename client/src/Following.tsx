import { useEffect, useState } from "react";
import { MapView, Point } from "./Map";
import { api, failure, toast } from "./api";
export function Following() {
  const [ward, set] = useState(""),
    [point, locate] = useState<Point>(),
    [failed, fail] = useState(false),
    [attempt, retry] = useState(0),
    [busy, wait] = useState(true);
  useEffect(() => {
    api
      .get("/notifications/following")
      .then(({ data }) => {
        set(data.ward ?? "");
        if (data.point) locate([data.point.lat, data.point.lng]);
        wait(false);
      })
      .catch(() => fail(true));
  }, [attempt]);
  return (
    <details>
      <summary>Nearby issue alerts</summary>
      {failed && (
        <p role="alert">
          Could not load alert preferences.{" "}
          <button
            className="link"
            onClick={() => {
              fail(false);
              retry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api.put("/notifications/following", {
              ward: ward || undefined,
              point: point ? { lat: point[0], lng: point[1] } : undefined,
            });
            toast(
              ward || point
                ? "Alert preferences saved"
                : "Area alerts turned off",
            );
          } catch (e) {
            failure(e);
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <p>
            Follow a ward, a 1 km circle or both. Clear both and save to stop
            area alerts.
          </p>
          <label>
            Ward to follow
            <input
              pattern="[0-9]{1,4}"
              value={ward}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <p>Click a map point for a 1 km circle. Your selection is private.</p>
          <MapView points={point ? [point] : []} select={locate} />
          {point && (
            <p>
              {point.map((v) => v.toFixed(4)).join(", ")}{" "}
              <button
                type="button"
                className="link"
                onClick={() => locate(undefined)}
              >
                Clear point
              </button>
            </p>
          )}
          <button>Save alerts</button>
        </fieldset>
      </form>
    </details>
  );
}
