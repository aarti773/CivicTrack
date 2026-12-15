import { notify } from "./operations.js";
import { active, radius } from "../shared/domain.js";
import mongoose, { model, Schema } from "mongoose";
import { z } from "zod";
import { Department, User } from "./models.js";
import { Issue } from "./issues.js";
import { requireThat } from "./auth.js";
import { ownPhotos } from "./images.js";
mongoose.set("transactionAsyncLocalStorage", true);
export const Audit = model(
  "AuditLog",
  new Schema(
    {
      actor: { type: Schema.Types.ObjectId, ref: "User" },
      target: { type: String, index: true },
      action: String,
      detail: String,
    },
    { timestamps: true },
  ),
);
export const atomic = <T>(fn: () => Promise<T>) =>
  mongoose.connection.transaction(fn);
export const objectId = z.string().regex(/^[a-f\d]{24}$/);
type Actor = InstanceType<typeof User>;
export function scopeFor(u: Actor) {
  if (u.role === "Citizen") return { owner: u._id };
  if (u.role === "Officer") {
    requireThat(u.department, "Missing department", 403);
    return {
      department: u.department,
      $or: [{ officer: null }, { officer: u._id }],
    };
  }
  return {};
}
