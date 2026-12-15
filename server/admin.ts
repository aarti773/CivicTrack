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
      .sort({ _id: -1 })
      .skip((page - 1) * 20)
      .limit(20),
    total: await User.countDocuments(query),
  });
});
admin.get("/departments", async (_, res) =>
  res.json(await Department.find().sort({ name: 1 })),
);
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
    user.set({
      role: data.department ? "Officer" : "Citizen",
      department: data.department,
      disabled: data.disabled,
      version: user.version + 1,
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
