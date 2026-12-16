import type { User } from "./models.js";
import { requireThat } from "./auth.js";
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
