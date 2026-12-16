import { model, Schema } from "mongoose";
import { position, report, Issue } from "./issues.js";
import { categories } from "../shared/domain.js";
import { z } from "zod";
const schema = new Schema(
  {
    category: { type: String, enum: categories, required: true },
    ward: { type: String, required: true },
    department: {
      type: Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    meters: { type: Number, required: true, min: 50, max: 50000 },
  },
  { timestamps: true },
).index({ category: 1, ward: 1 }, { unique: true });
export const Zone = model("ServiceArea", schema);
export const zoneInput = position
  .extend({
    ward: report.shape.ward,
    department: z.string().regex(/^[a-f\d]{24}$/),
    meters: z.number().int().min(50).max(50000),
  })
  .strict();
function radians(d: number) {
  return (d * Math.PI) / 180;
}
function distance(lat: number, lng: number, zone: InstanceType<typeof Zone>) {
  const a =
    Math.sin(radians(zone.lat - lat) / 2) ** 2 +
    Math.cos(radians(lat)) *
      Math.cos(radians(zone.lat)) *
      Math.sin(radians(zone.lng - lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
}
export function suggest(
  issue: InstanceType<typeof Issue>,
  zones: InstanceType<typeof Zone>[],
) {
  const [lng, lat] = issue.location!.coordinates;
  const match = zones
    .filter((z) => z.category === issue.category)
    .map((z) => ({ zone: z, meters: distance(lat, lng, z) }))
    .filter((m) => m.meters <= m.zone.meters)
    .sort(
      (a, b) => a.meters - b.meters || a.zone.ward.localeCompare(b.zone.ward),
    )[0];
  if (match)
    return {
      department: match.zone.department,
      ward: match.zone.ward,
      reason:
        "Matching category, " +
        Math.round(match.meters) +
        " m from service centre (radius " +
        match.zone.meters +
        " m)",
    };
  const fallback = zones.find(
    (z) => z.category === issue.category && z.ward === issue.ward,
  );
  return {
    ward: issue.ward,
    department: fallback?.department,
    reason: fallback
      ? "Outside mapped areas. Category and reported ward match only."
      : "No matching service area. Check the reported ward and choose a department.",
  };
}
