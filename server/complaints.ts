import { scopeFor, transition, Audit, atomic } from "./workflow.js";
import { priority } from "./priority.js";
import { position } from "./issues.js";
import { nearby, deadline } from "./operations.js";
import { Router } from "express";
import { guard } from "./auth.js";
import { Issue, criteria, report } from "./issues.js";
import { ownPhotos } from "./images.js";
export const complaints = Router();
complaints.use(guard());
complaints.post("/nearby", guard("Citizen"), async (req, res) => {
  const { category, lng, lat } = position.strict().parse(req.body);
  res.json(await nearby(category, [lng, lat]));
});
complaints.post("/", guard("Citizen"), async (req, res) => {
  const { lng, lat, ...data } = report.parse(req.body);
  const owner = res.locals.user.id;
  await ownPhotos(data.photos, owner);
  const item = await atomic(async () => {
    const created = await Issue.create({
      ...data,
      owner,
      location: { type: "Point", coordinates: [lng, lat] },
      due: await deadline(data.category, data.severity),
      timeline: [{ status: "Reported" }],
    });
    await Audit.create({
      actor: data.anonymous ? undefined : owner,
      target: created.tracking,
      action: "Report",
    });
    return created;
  });
  res.status(201).json({ tracking: item.tracking });
});
complaints.get("/", async (req, res) => {
  const u = res.locals.user;
  const { page, order, query } = criteria(req.query);
  const scope = scopeFor(u);
  const filter = { ...query, ...scope };
  const items = await Issue.find(filter)
    .select(
      "-owner " +
        (u.role === "Citizen"
          ? "-notes -officer -appeals.reviewer"
          : u.role === "Officer"
            ? "-appeals"
            : ""),
    )
    .sort({ createdAt: order, _id: order })
    .skip((page - 1) * 10)
    .limit(10);
  const counts = await Issue.aggregate([
    { $match: scope },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  const overdue = await Issue.countDocuments({
    ...scope,
    status: { $nin: ["Resolved", "Merged"] },
    due: { $lt: new Date() },
  });
  res.json({
    items: items.map((item) => ({
      ...item.toObject(),
      priority: priority(item),
    })),
    total: await Issue.countDocuments(filter),
    counts,
    overdue,
  });
});
complaints.post("/:tracking/actions", async (req, res) => {
  res.json(await transition(res.locals.user, req.params.tracking, req.body));
});
