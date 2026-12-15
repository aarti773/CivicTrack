import { Router } from "express";
import { guard } from "./auth.js";
import { Notice } from "./operations.js";
import { pagination } from "./issues.js";
export const alerts = Router();
alerts.use(guard());
alerts.get("/", async (req, res) => {
  const recipient = res.locals.user.id,
    { page } = pagination.strict().parse(req.query);
  res.json({
    items: await Notice.find({ recipient })
      .sort({ _id: -1 })
      .skip((page - 1) * 20)
      .limit(20),
    unread: await Notice.countDocuments({ recipient, read: false }),
  });
});
alerts.post("/read", async (_, res) => {
  await Notice.updateMany(
    { recipient: res.locals.user.id, read: false },
    { read: true },
  );
  res.json({ ok: true });
});
