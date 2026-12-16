import { model, Schema, Types } from "mongoose";
import { Issue } from "./issues.js";
import { User } from "./models.js";
import { categories, levels, active, radius } from "../shared/domain.js";
export const Rule = model(
  "SLAConfiguration",
  new Schema(
    {
      category: { type: String, enum: categories },
      severity: { type: String, enum: levels },
      hours: { type: Number, min: 1, max: 2160 },
    },
    { timestamps: true },
  ).index({ category: 1, severity: 1 }, { unique: true }),
);
const defaults = { Low: 168, Medium: 96, High: 48, Critical: 12 };
export async function deadline(
  category: (typeof categories)[number],
  severity: keyof typeof defaults,
) {
  const rule = await Rule.findOne({ category, severity });
  const hours =
    rule?.hours ??
    defaults[severity] * (category === "Water and drainage" ? 0.5 : 1);
  return new Date(Date.now() + hours * 3600000);
}
export const Notice = model(
  "Notification",
  new Schema(
    {
      recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
      message: { type: String, required: true },
      read: { type: Boolean, default: false },
    },
    { timestamps: true },
  )
    .index({ recipient: 1, createdAt: -1 })
    .index({ recipient: 1, _id: -1 })
    .index({ recipient: 1, read: 1 }),
);
export function notify(recipient: Types.ObjectId, message: string) {
  return Notice.create({ recipient, message });
}
export async function administrators(message: string) {
  const users = await User.find({ role: "Admin", disabled: false }).select(
    "_id",
  );
  if (users.length)
    await Notice.insertMany(users.map((u) => ({ recipient: u._id, message })));
  return users.length;
}
export function nearby(
  category: (typeof categories)[number],
  coordinates: number[],
) {
  return Issue.find({
    category,
    status: { $in: active },
    location: {
      $near: {
        $geometry: { type: "Point", coordinates },
        $maxDistance: radius,
      },
    },
  })
    .select("tracking status -_id")
    .limit(10);
}
