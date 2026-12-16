import { inWorkspace } from "./workspace.js";
import { timingSafeEqual } from "node:crypto";
import { escalate } from "./worker.js";
import mongoose from "mongoose";
import { images } from "./images.js";
import { complaints } from "./complaints.js";
import { admin } from "./admin.js";
import { alerts } from "./alerts.js";
import { dashboard } from "./public.js";
import express, { ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import cookie from "cookie-parser";
import { ZodError } from "zod";
import { auth } from "./auth.js";
import { rateLimit } from "express-rate-limit";
export const app = express();
if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
app.use(
  helmet({ crossOriginResourcePolicy: { policy: "same-site" } }),
  cors({ origin: process.env.CLIENT_ORIGIN || false, credentials: true }),
  rateLimit({
    limit: 300,
    windowMs: 60000,
    message: { error: "Try again in a minute" },
  }),
  cookie(),
  express.json({ limit: "32kb" }),
);
app.use((req, res, next) => {
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== process.env.CLIENT_ORIGIN
  ) {
    res.status(403).json({ error: "Invalid origin" });
    return;
  }
  res.set("Cache-Control", "no-store");
  next();
});
app.post("/api/jobs/escalate", async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const token = Buffer.from(req.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (
    !secret ||
    secret.length < 32 ||
    token.length !== expected.length ||
    !timingSafeEqual(token, expected)
  ) {
    res.sendStatus(401);
    return;
  }
  const escalated = await escalate();
  const demoEscalated = await inWorkspace(true, () => escalate());
  res.json({ escalated, ...(demoEscalated ? { demoEscalated } : {}) });
});
app.use("/api/auth", auth);
app.use("/api/notifications", alerts);
app.use("/api/public", dashboard);
app.use("/api/admin", admin);
app.use("/api/images", images);
app.use("/api/complaints", complaints);
app.get("/api/ready", async (_, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw Error();
    await mongoose.connection.db!.command({ ping: 1 }, { timeoutMS: 2000 });
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});
app.get("/api/health", (_, res) => res.json({ ok: true }));
app.use((_, res) => res.status(404).json({ error: "Route not found" }));
const errors: ErrorRequestHandler = (err, _, res, next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues[0].path.join(".") + " " + err.issues[0].message,
    });
    return;
  }
  if (err.name === "VersionError") {
    res
      .status(409)
      .json({ error: "Report updated by another user. Refresh and retry." });
    return;
  }
  if (err.code === 11000) {
    res.status(409).json({ error: "Already registered" });
    return;
  }
  if (err.httpStatus) {
    res.status(err.httpStatus).json({ error: err.message });
    return;
  }
  if (
    err.status === 400 ||
    err.status === 413 ||
    err.name === "MulterError" ||
    err.name === "CastError"
  ) {
    res.status(400).json({ error: "Invalid request or file size" });
    return;
  }
  console.error(err.name, err.code);
  res.status(500).json({ error: "Service error. Please try again." });
};
app.use(errors);
