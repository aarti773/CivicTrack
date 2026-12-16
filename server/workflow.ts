import { store } from "./workspace.js";
import { scopeFor } from "./access.js";
import { priority } from "./priority.js";
import { alertFollowers } from "./follows.js";
import { administrators, notify, deadline } from "./operations.js";
import { active, radius, levels } from "../shared/domain.js";
import mongoose, { model, Schema } from "mongoose";
import { z } from "zod";
import { Department, User } from "./models.js";
import { Issue, report } from "./issues.js";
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
const text = z.string().trim().min(3).max(1000);
export const action = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("Merge"),
      target: z.string().regex(/^CT-[0-9A-F]{8}$/),
    })
    .strict(),
  z.object({ action: z.literal("Verify") }).strict(),
  z
    .object({
      action: z.literal("Assign"),
      department: objectId,
      ward: report.shape.ward.optional(),
      officer: objectId.optional(),
    })
    .strict(),
  z.object({ action: z.literal("Start") }).strict(),
  z
    .object({
      action: z.literal("Proof"),
      remarks: text,
      photos: z.array(z.string().uuid()).min(1).max(3),
    })
    .strict(),
  z
    .object({
      action: z.literal("Priority"),
      level: z.enum(levels).nullable(),
      remarks: text,
    })
    .strict(),
  z
    .object({
      action: z.literal("Review"),
      request: objectId,
      decision: z.enum(["Approved", "Denied"]),
      remarks: text,
    })
    .strict(),
  z.object({ action: z.literal("Confirm") }).strict(),
  z.object({ action: z.literal("Reopen"), remarks: text }).strict(),
  z.object({ action: z.literal("Note"), remarks: text }).strict(),
  z.object({ action: z.literal("Deadline"), due: z.iso.datetime() }).strict(),
]);
type Actor = InstanceType<typeof User>;
export async function transition(u: Actor, tracking: string, input: unknown) {
  const change = action.parse(input);
  return atomic(async () => {
    const issue = await store(Issue).findOne({ tracking, ...scopeFor(u) });
    requireThat(issue, "Report unavailable", 404);
    const citizen = ["Confirm", "Reopen"].includes(change.action);
    requireThat(
      citizen
        ? u.role === "Citizen"
        : [
              "Verify",
              "Assign",
              "Deadline",
              "Merge",
              "Priority",
              "Review",
            ].includes(change.action)
          ? u.role === "Admin"
          : u.role !== "Citizen",
      "Access denied",
      403,
    );
    const valid = (...allowed: string[]) =>
      requireThat(
        allowed.includes(issue.status),
        "Action unavailable at this stage",
        409,
      );
    let assignment = {};
    const old = issue.status;
    const pending = issue.appeals.find((a) => a.decision === "Pending");
    if (pending)
      requireThat(
        !["Merge", "Confirm", "Reopen"].includes(change.action),
        "An appeal is awaiting review",
        409,
      );
    let update = "";
    let detail = "";
    switch (change.action) {
      case "Merge": {
        valid(...active);
        requireThat(change.target !== tracking, "Choose another report");
        const parent = await store(Issue).findOneAndUpdate(
          {
            tracking: change.target,
            category: issue.category,
            status: { $in: active },
            createdAt: { $lt: issue.createdAt },
            location: {
              $geoWithin: {
                $centerSphere: [issue.location!.coordinates, radius / 6371000],
              },
            },
          },
          { $inc: { __v: 1 } },
        );
        requireThat(
          parent,
          "Select an older active report in the same category within 150 m",
        );
        issue.mergedInto = change.target;
        issue.status = "Merged";
        detail = change.target;
        break;
      }
      case "Verify":
        valid("Reported");
        issue.status = "Verified";
        break;
      case "Assign": {
        valid("Verified", "Assigned", "In progress");
        const unit = await store(Department).findById(change.department);
        requireThat(unit, "Unknown department");
        const ward = change.ward ?? issue.ward;
        assignment = {
          assignedTo: unit.name,
          assignedBy: u._id,
          ward,
          officer: change.officer,
        };
        if (change.officer)
          requireThat(
            await store(User).exists({
              _id: change.officer,
              role: "Officer",
              department: change.department,
              disabled: false,
            }),
            "Officer unavailable",
          );
        issue.set({
          department: change.department,
          officer: change.officer,
          status: "Assigned",
          ward,
        });
        detail =
          unit.name +
          " · ward " +
          ward +
          " · " +
          change.department +
          " " +
          (change.officer || "");
        break;
      }
      case "Start":
        valid("Assigned");
        issue.status = "In progress";
        break;
      case "Proof":
        valid("In progress");
        await ownPhotos(change.photos, u.id);
        issue.status = "Awaiting confirmation";
        break;
      case "Confirm":
        valid("Awaiting confirmation");
        issue.status = "Resolved";
        issue.resolvedAt = new Date();
        break;
      case "Reopen":
        valid("Awaiting confirmation", "Resolved");
        issue.appeals.push({ reason: change.remarks, from: old });
        update = "Reopening requested";
        await administrators(tracking + " · " + update);
        break;
      case "Review":
        requireThat(
          pending && String(pending._id) === change.request,
          "Request already reviewed or unavailable",
          409,
        );
        pending.set({
          reviewer: u._id,
          reviewedAt: new Date(),
          decision: change.decision,
          response: change.remarks,
        });
        detail = change.request + " · " + change.decision;
        update = "Reopening " + change.decision.toLowerCase();
        if (change.decision === "Approved") {
          pending.priorDue = issue.due;
          pending.priorResolution = issue.resolvedAt;
          pending.nextDue = await deadline(issue.category, issue.severity);
          if ((issue.resolvedAt ?? new Date()) > issue.due || issue.escalated)
            issue.missedDeadline = true;
          issue.due = pending.nextDue;
          detail +=
            " · " +
            pending.priorDue.toISOString() +
            " → " +
            issue.due.toISOString();
          issue.status = "In progress";
          issue.resolvedAt = undefined;
          issue.escalated = false;
          if (issue.officer)
            await notify(issue.officer, tracking + " · Reopened");
        }
        break;
      case "Priority":
        valid(...active);
        detail =
          priority(issue).level +
          " → " +
          (change.level ?? "Automatic") +
          " · " +
          change.remarks;
        issue.priorityOverride = change.level ?? undefined;
        update = "Priority updated to " + priority(issue).level;
        break;
      case "Note":
        issue.notes.push({ author: u._id, text: change.remarks });
        break;
      case "Deadline":
        valid("Reported", "Verified", "Assigned", "In progress");
        requireThat(
          Date.parse(change.due) > Date.now(),
          "Choose a future deadline",
        );
        detail = issue.due.toISOString() + " → " + change.due;
        if (issue.due < new Date() || issue.escalated)
          issue.missedDeadline = true;
        issue.due = new Date(change.due);
        issue.escalated = false;
        break;
    }
    if (old !== issue.status || change.action === "Assign")
      issue.timeline.push({
        ...assignment,
        status: issue.status,
        remarks:
          change.action === "Review"
            ? "Reopening approved"
            : "remarks" in change
              ? change.remarks
              : undefined,
        photos: "photos" in change ? change.photos : [],
      });
    await issue.save();
    if (old !== issue.status) await alertFollowers(issue);
    if (change.action !== "Note") {
      const message =
        tracking +
        " · " +
        (update ||
          (change.action === "Deadline" ? "Deadline updated" : issue.status)) +
        (issue.mergedInto ? " into " + issue.mergedInto : "");
      await notify(issue.owner, message);
      if (change.action === "Assign" && issue.officer)
        await notify(issue.officer, message);
      if (!update || old !== issue.status)
        for (const child of await store(Issue).find({ mergedInto: tracking }))
          await notify(child.owner, message);
    }
    await store(Audit).create({
      actor: issue.anonymous && citizen ? undefined : u._id,
      target: tracking,
      action: change.action,
      detail,
    });
    return {
      status: issue.status,
      emailOwner: old !== issue.status ? issue.owner : undefined,
    };
  });
}
