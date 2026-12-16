import { store } from "./workspace.js";
import { Issue } from "./issues.js";
import { administrators, notify } from "./operations.js";
import { Audit, atomic } from "./workflow.js";
import { active } from "../shared/domain.js";
export async function escalate(now = new Date()) {
  let count = 0;
  for (let i = 0; i < 200; i++) {
    const changed = await atomic(async () => {
      const item = await store(Issue).findOneAndUpdate(
        { due: { $lt: now }, status: { $in: active }, escalated: false },
        {
          $set: { escalated: true },
          $push: { escalations: now },
          $inc: { __v: 1 },
        },
        { sort: { due: 1 }, returnDocument: "after" },
      );
      if (!item) return false;
      const message =
        item.tracking + " · Deadline missed, escalated to administration";
      if (!(await administrators(message)))
        throw Error("Provision an administrator before enabling escalation");
      await notify(item.owner, message);
      await store(Audit).create({ target: item.tracking, action: "Escalate" });
      return true;
    });
    if (!changed) break;
    count++;
  }
  return count;
}
export async function schedule() {
  try {
    await escalate();
  } catch (e) {
    console.error(
      "Escalation scan failed",
      e instanceof Error ? e.name : "Unknown",
    );
  } finally {
    setTimeout(schedule, 60000).unref();
  }
}
