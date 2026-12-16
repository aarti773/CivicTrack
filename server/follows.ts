import { store } from "./workspace.js";
import { model, Schema } from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { guard } from "./auth.js";
import { position, report, Issue } from "./issues.js";
import { User } from "./models.js";
import { Notice } from "./operations.js";
const Follow = model(
  "Follow",
  new Schema(
    {
      user: {
        type: Schema.Types.ObjectId,
        ref: "User",
        unique: true,
        required: true,
      },
      ward: { type: String, index: true },
      center: {
        type: { type: String, enum: ["Point"] },
        coordinates: { type: [Number], default: undefined },
      },
    },
    { timestamps: true },
  ).index({ center: "2dsphere" }),
);
const prefs = z
  .object({
    ward: report.shape.ward.optional(),
    point: position.pick({ lat: true, lng: true }).strict().optional(),
  })
  .strict();
export const follows = Router();
follows.use(guard("Citizen"));
follows.get("/", async (_, res) => {
  const record = await store(Follow).findOne({ user: res.locals.user.id });
  const coords = record?.center?.coordinates;
  res.json({
    ward: record?.ward,
    point: coords ? { lng: coords[0], lat: coords[1] } : undefined,
  });
});
follows.put("/", async (req, res) => {
  const { ward, point } = prefs.parse(req.body);
  const user = res.locals.user.id;
  if (!ward && !point) await store(Follow).deleteOne({ user });
  else
    await store(Follow).replaceOne(
      { user },
      {
        user,
        ward,
        center: point
          ? { type: "Point", coordinates: [point.lng, point.lat] }
          : undefined,
      },
      { upsert: true, runValidators: true },
    );
  res.json({ ok: true });
});
export async function alertFollowers(issue: InstanceType<typeof Issue>) {
  const matches = await store(Follow)
    .find({
      user: { $ne: issue.owner },
      $or: [
        { ward: issue.ward },
        {
          center: {
            $geoWithin: {
              $centerSphere: [issue.location!.coordinates, 1000 / 6371000],
            },
          },
        },
      ],
    })
    .select("user");
  if (!matches.length) return;
  const users = await store(User)
    .find({
      _id: { $in: matches.map((m) => m.user) },
      role: "Citizen",
      disabled: false,
    })
    .select("_id");
  if (users.length)
    await store(Notice).insertMany(
      users.map((u) => ({
        recipient: u._id,
        message:
          "Area update · Ward " +
          issue.ward +
          " · " +
          issue.category +
          " · " +
          issue.status,
      })),
    );
}
