import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
export type Point = [number, number];
// Combine only the public cells already rounded and suppressed by the API.
function publicMarkers(map: L.Map, points: Point[], counts: number[]) {
  const layer = L.layerGroup().addTo(map);
  function redraw() {
    layer.clearLayers();
    const groups = new Map<string, { center: Point; total: number }>();
    points.forEach((p, i) => {
      const pixel = map.project(p);
      const tile = Math.floor(pixel.x / 48) + "," + Math.floor(pixel.y / 48);
      const group = groups.get(tile) ?? { center: p, total: 0 };
      group.total += counts[i];
      groups.set(tile, group);
    });
    for (const { center, total } of groups.values()) {
      L.marker(center, {
        icon: L.divIcon({
          className: "map-count",
          html: String(total),
          iconSize: [38, 38],
        }),
        title: total + " reports",
        alt: total + " reports",
      })
        .bindPopup(total + " reports")
        .addTo(layer);
    }
  }
  redraw();
  map.on("zoomend", redraw);
}
export function MapView({
  points,
  select,
  counts,
}: {
  counts?: number[];
  points: Point[];
  select?: (p: Point) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const currentMap = useRef<L.Map | null>(null);
  const [tileError, setTileError] = useState(false);
  const key = JSON.stringify([points, counts]);
  useEffect(() => {
    const map = L.map(element.current!, { scrollWheelZoom: false }).setView(
      [20.59, 78.96],
      4,
    );
    currentMap.current = map;
    let started = false;
    function show() {
      if (!element.current?.clientWidth) return;
      map.invalidateSize();
      if (started) return;
      started = true;
      setTileError(false);
      if (points.length)
        map.fitBounds(points, { maxZoom: 16, padding: [25, 25] });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      })
        .on("tileerror", () => setTileError(true))
        .on("tileload", () => setTileError(false))
        .addTo(map);
      if (counts) publicMarkers(map, points, counts);
      else
        for (const p of points)
          L.circleMarker(p, {
            radius: 9,
            color: "#fff",
            fillColor: "#a43c20",
            fillOpacity: 1,
          }).addTo(map);
      if (select)
        map.on("click", ({ latlng }) => select([latlng.lat, latlng.lng]));
    }
    const resize = new ResizeObserver(show);
    resize.observe(element.current!);
    show();
    return () => {
      resize.disconnect();
      currentMap.current = null;
      map.remove();
    };
  }, [key]);
  return (
    <>
      <div
        ref={element}
        className="h-64 rounded-xl my-3"
        role="region"
        aria-label="Location map"
      />
      {tileError && (
        <p role="status">Map tiles unavailable. Check your connection.</p>
      )}
      {select && (
        <button
          type="button"
          className="link"
          onClick={() => {
            const center = currentMap.current?.getCenter();
            if (center) select([center.lat, center.lng]);
          }}
        >
          Use map centre
        </button>
      )}
    </>
  );
}
