import { store } from "./workspace.js";
import { model } from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { guard, requireThat } from "./auth.js";
import { Issue, pagination } from "./issues.js";
import { Audit, atomic } from "./workflow.js";
import { User } from "./models.js";
import { active } from "../shared/domain.js";

// Moving the document removes it from every live query, including the SLA worker.
const archive = Issue.schema.clone();
archive.add({ removedAt: { type: Date, index: true } });
const Deleted = model("DeletedComplaint", archive);
const reference = z.string().regex(/^CT-[A-F0-9]{8}$/);
export const removal = Router();

removal.delete("/:tracking", guard("Citizen", "Admin"), async (req, res) => {
  const tracking = reference.parse(req.params.tracking);
  const user = res.locals.user;
  const citizen = user.role === "Citizen";
  const { reason } = z
    .object({ reason: z.string().trim().min(3).max(300) })
    .strict()
    .parse(req.body);
  await atomic(async () => {
    const issue = await store(Issue).findOne({
      tracking,
      ...(citizen ? { owner: user._id } : {}),
    });
    requireThat(issue, "Report unavailable", 404);
    requireThat(
      !citizen || issue.status === "Reported",
      "Only new reports can be withdrawn",
      409,
    );
    requireThat(
      !issue.appeals.some((a) => a.decision === "Pending"),
      "Review the pending appeal first",
      409,
    );
    requireThat(
      !issue.mergedInto &&
        !(await store(Issue).exists({ mergedInto: tracking })),
      "Linked reports must remain available",
      409,
    );
    await new (store(Deleted))({
      ...issue.toObject(),
      removedAt: new Date(),
    }).save({ timestamps: false });
    await store(Issue).deleteOne({ _id: issue._id });
    await store(Audit).create({
      action: "Delete report",
      target: tracking,
      actor: citizen && issue.anonymous ? undefined : user._id,
      detail:
        citizen && issue.anonymous ? "Withdrawn by anonymous reporter" : reason,
    });
  });
  res.json({ ok: true });
});

removal.get("/deleted", guard("Admin"), async (req, res) => {
  const { page } = pagination.strict().parse(req.query);
  const rows = await store(Deleted)
    .find()
    .select("tracking category ward status removedAt -_id")
    .sort({ removedAt: -1, _id: -1 })
    .skip((page - 1) * 10)
    .limit(11);
  res.json({ items: rows.slice(0, 10), hasNext: rows.length > 10 });
});

removal.post("/:tracking/restore", guard("Admin"), async (req, res) => {
  const tracking = reference.parse(req.params.tracking);
  await atomic(async () => {
    const item = await store(Deleted).findOne({ tracking });
    requireThat(item, "Deleted report unavailable", 404);
    const issue = new (store(Issue))(item.toObject());
    if (
      issue.officer &&
      active.includes(issue.status) &&
      !(await store(User).exists({
        _id: issue.officer,
        role: "Officer",
        department: issue.department,
        disabled: false,
      }))
    )
      issue.officer = undefined;
    await issue.save({ timestamps: false });
    await store(Deleted).deleteOne({ _id: item._id });
    await store(Audit).create({
      action: "Restore report",
      target: tracking,
      actor: res.locals.user.id,
    });
  });
  res.json({ ok: true });
});
