import { store } from "./workspace.js";
import { follows } from "./follows.js";
import { Router } from "express";
import { guard } from "./auth.js";
import { Notice } from "./operations.js";
import { pagination } from "./issues.js";
export const alerts = Router();
alerts.use("/following", follows);
alerts.use(guard());
alerts.get("/", async (req, res) => {
  const recipient = res.locals.user.id,
    { page } = pagination.strict().parse(req.query);
  const items = await store(Notice)
    .find({ recipient })
    .sort({ _id: -1 })
    .skip((page - 1) * 20)
    .limit(21);
  res.json({
    items: items.slice(0, 20),
    hasNext: items.length > 20,
    unread: await store(Notice).countDocuments({ recipient, read: false }),
  });
});
alerts.post("/read", async (_, res) => {
  await store(Notice).updateMany(
    { recipient: res.locals.user.id, read: false },
    { read: true },
  );
  res.json({ ok: true });
});
