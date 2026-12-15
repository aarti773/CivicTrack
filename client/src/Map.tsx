import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
export type Point = [number, number];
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
  const key = JSON.stringify([points, counts]);
  useEffect(() => {
    const map = L.map(element.current!, { scrollWheelZoom: false }).setView(
      [20.59, 78.96],
      4,
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    if (points.length)
      map.fitBounds(points, { maxZoom: 16, padding: [25, 25] });
    points.forEach((p, i) => {
      const marker = L.circleMarker(p, {
        radius: counts ? Math.min(28, 7 + Math.sqrt(counts[i])) : 9,
        color: "#fff",
        fillColor: "#ce4820",
        fillOpacity: 1,
      }).addTo(map);
      if (counts) marker.bindPopup(counts[i] + " reports");
    });
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(element.current!);
    if (select)
      map.on("click", ({ latlng }) => select([latlng.lat, latlng.lng]));
    return () => {
      resize.disconnect();
      map.remove();
    };
  }, [key]);
  return (
    <div
      ref={element}
      className="h-64 rounded-xl my-3"
      aria-label="Location map"
    />
  );
}
