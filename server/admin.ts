import { store } from "./workspace.js";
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
  res.json(await store(Zone).find().sort({ category: 1, ward: 1 })),
);
admin.put("/areas", async (req, res) => {
  const data = zoneInput.parse(req.body);
  await atomic(async () => {
    requireThat(
      await store(Department).exists({ _id: data.department }),
      "Unknown department",
    );
    await store(Zone).updateOne(
      { category: data.category, ward: data.ward },
      data,
      {
        upsert: true,
        runValidators: true,
      },
    );
    await store(Audit).create({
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
    const removed = await store(Zone).findByIdAndDelete(id);
    requireThat(removed, "Area missing", 404);
    await store(Audit).create({
      actor: res.locals.user.id,
      target: id,
      action: "Remove service area",
      detail: removed.category + " · " + removed.ward,
    });
  });
  res.json({ ok: true });
});
admin.get("/rules", async (_, res) => res.json(await store(Rule).find()));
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
    await store(Rule).updateOne(
      { category, severity },
      { hours },
      { upsert: true },
    );
    await store(Audit).create({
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
    users: await store(User)
      .find(query)
      .select("name email role department disabled verified demo")
      .sort({ _id: -1 })
      .skip((page - 1) * 20)
      .limit(20),
    total: await store(User).countDocuments(query),
  });
});
admin.get("/departments", async (_, res) => {
  const loads = await store(Issue).aggregate([
    { $match: { status: { $in: active }, department: { $type: "objectId" } } },
    { $group: { _id: "$department", count: { $sum: 1 } } },
  ]);
  const officers = await store(User)
    .find({ role: "Officer", disabled: false })
    .select("name department")
    .sort({ name: 1 });
  const counts = new Map(loads.map((l) => [String(l._id), l.count]));
  res.json(
    (await store(Department).find().sort({ name: 1 })).map((d) => ({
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
      const department = await store(Department).create(data);
      await store(Audit).create({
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
        await store(Department).exists({ _id: data.department }),
        "Invalid department",
      );
    const user = await store(User).findOne({
      _id: id,
      role: { $ne: "Admin" },
      demo: { $ne: true },
    });
    requireThat(user, "Account unavailable", 404);
    if (
      user.role === "Officer" &&
      (data.disabled || data.department !== String(user.department))
    ) {
      requireThat(
        !(await store(Issue).exists({
          officer: user._id,
          status: { $in: active },
        })),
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
    await store(Audit).create({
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
  const entries = await store(Audit)
    .find()
    .sort({ _id: -1 })
    .skip((page - 1) * 25)
    .limit(26)
    .lean();
  res.set("X-Has-Next", String(entries.length > 25));
  const rows = entries.slice(0, 25);
  // Resolve only the references recorded in this page. Never look up a report's owner.
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.actor) ids.add(String(row.actor));
    if (row.target && /^[a-f\d]{24}$/i.test(row.target)) ids.add(row.target);
    if (row.action === "Assign" || row.action === "Account update")
      for (const id of row.detail?.match(/\b[a-f\d]{24}\b/gi) ?? [])
        ids.add(id);
  }
  const filter = { _id: { $in: [...ids] } };
  const [users, departments] = await Promise.all([
    store(User).find(filter).select("name").lean(),
    store(Department).find(filter).select("name").lean(),
  ]);
  const names = new Map(
    [...users, ...departments].map((item) => [String(item._id), item.name]),
  );
  res.json(
    rows.map((row) => {
      const actorName = row.actor
        ? names.get(String(row.actor)) || "Former account"
        : ["Report", "Reopen", "Confirm", "Delete report"].includes(
              row.action ?? "",
            )
          ? "Anonymous citizen"
          : "System";
      let targetName = names.get(row.target ?? "") || row.target;
      let description = row.detail;
      if (row.action === "Account update" && row.detail) {
        try {
          const { department, disabled } = JSON.parse(row.detail);
          description = [
            disabled ? "Disabled" : "Active",
            department ? names.get(department) || "Officer" : "Citizen",
          ].join(" · ");
        } catch {
          description = "Access changed";
        }
      } else if (row.action === "Assign") {
        description = row.detail?.replace(
          / · [a-f\d]{24}\s*([a-f\d]{24})?$/i,
          (_, officer) =>
            officer ? " · " + (names.get(officer) || "Officer") : "",
        );
      } else if (row.action === "Review") {
        description = row.detail?.replace(/^[a-f\d]{24} · /i, "");
      } else if (row.action === "Remove service area") {
        targetName = row.detail;
        description = undefined;
      }
      if (targetName && /^[a-f\d]{24}$/i.test(targetName))
        targetName = "Archived record";
      return { ...row, actorName, targetName, description };
    }),
  );
});
