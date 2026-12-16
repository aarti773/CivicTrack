import { store } from "./workspace.js";
import { sendStatus } from "./mail.js";
import { waitUntil } from "@vercel/functions";
import { scopeFor } from "./access.js";
import { transition, Audit, atomic } from "./workflow.js";
import { Zone, suggest } from "./routing.js";
import { priority } from "./priority.js";
import { position } from "./issues.js";
import { nearby, deadline } from "./operations.js";
import { Router } from "express";
import { guard } from "./auth.js";
import { Issue, criteria, report } from "./issues.js";
import { ownPhotos } from "./images.js";
import { removal } from "./removal.js";
export const complaints = Router();
complaints.use(guard());
complaints.use(removal);
complaints.post("/nearby", guard("Citizen"), async (req, res) => {
  const { category, lng, lat } = position.strict().parse(req.body);
  res.json(await nearby(category, [lng, lat]));
});
complaints.post("/", guard("Citizen"), async (req, res) => {
  const { lng, lat, ...data } = report.parse(req.body);
  const owner = res.locals.user.id;
  await ownPhotos(data.photos, owner);
  const item = await atomic(async () => {
    const created = await store(Issue).create({
      ...data,
      owner,
      location: { type: "Point", coordinates: [lng, lat] },
      due: await deadline(data.category, data.severity),
      timeline: [{ status: "Reported" }],
    });
    await store(Audit).create({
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
  const items = await store(Issue)
    .find(filter)
    .select(
      "-owner " +
        (u.role === "Admin" ? "" : "-timeline.officer -timeline.assignedBy ") +
        (u.role === "Citizen"
          ? "-notes -officer -appeals.reviewer"
          : u.role === "Officer"
            ? "-appeals"
            : ""),
    )
    .sort({ createdAt: order, _id: order })
    .skip((page - 1) * 10)
    .limit(10);
  const zones =
    u.role === "Admin"
      ? await store(Zone).find({
          category: { $in: items.map((i) => i.category) },
        })
      : [];
  const counts = await store(Issue).aggregate([
    { $match: scope },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  const overdue = await store(Issue).countDocuments({
    ...scope,
    status: { $nin: ["Resolved", "Merged"] },
    due: { $lt: new Date() },
  });
  res.json({
    items: items.map((item) => ({
      ...item.toObject(),
      priority: priority(item),
      routing: u.role === "Admin" ? suggest(item, zones) : undefined,
    })),
    total: await store(Issue).countDocuments(filter),
    counts,
    overdue,
  });
});
complaints.post("/:tracking/actions", async (req, res) => {
  const { status, emailOwner } = await transition(
    res.locals.user,
    req.params.tracking,
    req.body,
  );
  if (emailOwner)
    waitUntil(
      sendStatus(emailOwner, req.params.tracking, status).catch(() =>
        console.warn("Status email unavailable"),
      ),
    );
  res.json({ status });
});
