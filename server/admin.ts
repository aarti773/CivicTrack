import { Zone, zoneInput } from "./routing.js";
import { performance } from "./metrics.js";
import { active } from "../shared/domain.js";
import { Issue } from "./issues.js";
import { Rule } from "./operations.js";
import { categories, levels } from "../shared/domain.js";
import { Router } from "express";
import { z } from "zod";
import { guard, label, requireThat } from "./auth.js";
import { User, Department } from "./models.js";
import { Audit, atomic, objectId } from "./workflow.js";
import { pagination } from "./issues.js";
export const admin = Router();
admin.use(guard("Admin"));
admin.get("/performance", async (req, res) =>
  res.json(await performance(req.query)),
);
admin.get("/areas", async (_, res) =>
  res.json(await Zone.find().sort({ category: 1, ward: 1 })),
);
admin.put("/areas", async (req, res) => {
  const data = zoneInput.parse(req.body);
  await atomic(async () => {
    requireThat(
      await Department.exists({ _id: data.department }),
      "Unknown department",
    );
    await Zone.updateOne({ category: data.category, ward: data.ward }, data, {
      upsert: true,
      runValidators: true,
    });
    await Audit.create({
      actor: res.locals.user.id,
      target: data.department,
      action: "Set service area",
      detail: data.category + " · " + data.ward,
    });
  });
  res.json({ ok: true });
});
admin.delete("/areas/:id", async (req, res) => {
  const id = objectId.parse(req.params.id);
  await atomic(async () => {
    const removed = await Zone.findByIdAndDelete(id);
    requireThat(removed, "Area missing", 404);
    await Audit.create({
      actor: res.locals.user.id,
      target: id,
      action: "Remove service area",
      detail: removed.category + " · " + removed.ward,
    });
  });
  res.json({ ok: true });
});
admin.get("/rules", async (_, res) => res.json(await Rule.find()));
admin.put("/rules", async (req, res) => {
  const { category, severity, hours } = z
    .object({
      category: z.enum(categories),
      severity: z.enum(levels),
      hours: z.number().int().min(1).max(2160),
    })
    .strict()
    .parse(req.body);
  await atomic(async () => {
    await Rule.updateOne({ category, severity }, { hours }, { upsert: true });
    await Audit.create({
      actor: res.locals.user.id,
      target: category,
      action: "SLA " + severity,
      detail: String(hours),
    });
  });
  res.json({ ok: true });
});
admin.get("/users", async (req, res) => {
  const { page, email } = pagination
    .extend({ email: z.string().email().optional() })
    .strict()
    .parse(req.query);
  const query = email ? { email: email.toLowerCase() } : {};
  res.json({
    users: await User.find(query)
      .select("name email role department disabled verified")
      .sort({ _id: -1 })
      .skip((page - 1) * 20)
      .limit(20),
    total: await User.countDocuments(query),
  });
});
admin.get("/departments", async (_, res) => {
  const loads = await Issue.aggregate([
    { $match: { status: { $in: active }, department: { $type: "objectId" } } },
    { $group: { _id: "$department", count: { $sum: 1 } } },
  ]);
  const officers = await User.find({ role: "Officer", disabled: false })
    .select("name department")
    .sort({ name: 1 });
  const counts = new Map(loads.map((l) => [String(l._id), l.count]));
  res.json(
    (await Department.find().sort({ name: 1 })).map((d) => ({
      ...d.toObject(),
      workload: counts.get(d.id) ?? 0,
      officers: officers
        .filter((o) => o.department?.equals(d._id))
        .map((o) => ({ _id: o.id, name: o.name })),
    })),
  );
});
admin.post("/departments", async (req, res) => {
  const data = z.object({ name: label }).strict().parse(req.body);
  res.status(201).json(
    await atomic(async () => {
      const department = await Department.create(data);
      await Audit.create({
        actor: res.locals.user.id,
        target: department.id,
        action: "Create department",
      });
      return department;
    }),
  );
});
admin.patch("/users/:id", async (req, res) => {
  const id = objectId.parse(req.params.id);
  const data = z
    .object({ department: objectId.optional(), disabled: z.boolean() })
    .strict()
    .parse(req.body);
  await atomic(async () => {
    if (data.department)
      requireThat(
        await Department.exists({ _id: data.department }),
        "Invalid department",
      );
    const user = await User.findOne({ _id: id, role: { $ne: "Admin" } });
    requireThat(user, "Account unavailable", 404);
    if (
      user.role === "Officer" &&
      (data.disabled || data.department !== String(user.department))
    ) {
      requireThat(
        !(await Issue.exists({ officer: user._id, status: { $in: active } })),
        "Reassign active reports before changing this officer’s access",
        409,
      );
    }
    user.set({
      role: data.department ? "Officer" : "Citizen",
      department: data.department,
      disabled: data.disabled,
      version: user.version + 1,
      reset: undefined,
      verify: undefined,
    });
    await user.save();
    await Audit.create({
      actor: res.locals.user.id,
      target: id,
      action: "Account update",
      detail: JSON.stringify(data),
    });
  });
  res.json({ ok: true });
});
admin.get("/audit", async (req, res) => {
  const { page } = pagination.strict().parse(req.query);
  res.json(
    await Audit.find()
      .sort({ _id: -1 })
      .skip((page - 1) * 25)
      .limit(25),
  );
});
