import { store } from "./workspace.js";
import { inWorkspace } from "./workspace.js";
import { digest, mailEnabled, issueCode } from "./mail.js";
import { waitUntil } from "@vercel/functions";
import { Router, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { User } from "./models.js";
export function requireThat(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition)
    throw Object.assign(new Error(message), { httpStatus: status });
}
export const secret = () => z.string().min(32).parse(process.env.JWT_SECRET);
export const label = z.string().trim().min(2).max(80);
const credentials = z
  .object({
    email: z.string().trim().email().max(254).toLowerCase(),
    password: z
      .string()
      .min(10)
      .refine((v) => Buffer.byteLength(v) <= 72),
  })
  .strict();
export const guard =
  (...roles: string[]): RequestHandler =>
  async (req, res, next) => {
    let token;
    try {
      token = jwt.verify(req.cookies.session, secret(), {
        algorithms: ["HS256"],
      });
    } catch {}
    requireThat(token && typeof token !== "string", "Sign in to continue", 401);
    return inWorkspace(token.demo === true, async () => {
      const user = await store(User).findOne({
        _id: token.sub,
        version: token.version,
        disabled: false,
      });
      requireThat(user, "Session expired", 401);
      requireThat(
        !roles.length || roles.includes(user.role),
        "Access denied",
        403,
      );
      res.locals.user = user;
      next();
    });
  };
export const auth = Router();
auth.use(
  ["/forgot", "/reset", "/verification", "/verify"],
  (_req, res, next) => {
    if (!mailEnabled()) {
      res.status(503).json({ error: "Email is disabled" });
      return;
    }
    next();
  },
);
const limit = rateLimit({
  windowMs: 900000,
  limit: 30,
  message: { error: "Too many attempts. Try again later." },
});
const cookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api",
};
const mailLimit = rateLimit({
  windowMs: 900000,
  limit: 12,
  message: { error: "Try again later" },
});
const code = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{32}$/);
auth.post("/forgot", mailLimit, async (req, res) => {
  const { email } = credentials.pick({ email: true }).parse(req.body);
  waitUntil(
    issueCode(email, "reset").catch(() =>
      console.warn("Recovery request failed"),
    ),
  );
  res.status(202).json({ ok: true });
});
auth.post("/reset", mailLimit, async (req, res) => {
  const data = credentials.extend({ code }).parse(req.body);
  const password = await bcrypt.hash(data.password, 12);
  const result = await store(User).updateOne(
    {
      email: data.email,
      disabled: false,
      "reset.hash": digest(data.code),
      "reset.until": { $gt: new Date() },
    },
    {
      $set: { password, verified: true },
      $unset: { reset: 1, verify: 1 },
      $inc: { version: 1 },
    },
  );
  requireThat(result.modifiedCount, "Invalid or expired code");
  res.json({ ok: true });
});
auth.post("/verification", mailLimit, guard(), async (_, res) => {
  requireThat(
    await issueCode(res.locals.user.email, "verify"),
    "Could not send a code. Check email settings or retry in one minute.",
    503,
  );
  res.json({ ok: true });
});
auth.post("/verify", mailLimit, guard(), async (req, res) => {
  const data = z.object({ code }).strict().parse(req.body);
  const user = await store(User).findOneAndUpdate(
    {
      _id: res.locals.user.id,
      disabled: false,
      "verify.hash": digest(data.code),
      "verify.until": { $gt: new Date() },
    },
    { $set: { verified: true }, $unset: { verify: 1 } },
    { returnDocument: "after" },
  );
  requireThat(user, "Invalid or expired code");
  res.json(profile(user));
});
auth.patch("/email-updates", guard(), async (req, res) => {
  const { enabled } = z
    .object({ enabled: z.boolean() })
    .strict()
    .parse(req.body);
  requireThat(
    !enabled || (mailEnabled() && res.locals.user.verified),
    "Verify your email first",
    403,
  );
  const user = await store(User).findByIdAndUpdate(
    res.locals.user.id,
    { $set: { emailUpdates: enabled } },
    { returnDocument: "after" },
  );
  requireThat(user, "Account unavailable", 404);
  res.json(profile(user));
});
auth.post("/register", limit, async (req, res) => {
  const data = credentials.extend({ name: label }).parse(req.body);
  requireThat(
    !data.email.endsWith("@civictrack.example"),
    "Reserved demo address",
  );
  await store(User).create({
    ...data,
    password: await bcrypt.hash(data.password, 12),
  });
  res.status(201).json({ ok: true });
});
auth.post("/login", limit, async (req, res) => {
  const data = credentials.parse(req.body);
  const demo = data.email.endsWith("@civictrack.example");
  const user = await inWorkspace(demo, async () =>
    store(User)
      .findOne({
        email: data.email,
        disabled: false,
      })
      .select("+password"),
  );
  requireThat(
    user && (await bcrypt.compare(data.password, user.password)),
    "Invalid credentials",
    401,
  );
  const token = jwt.sign({ version: user.version, demo }, secret(), {
    subject: user.id,
    expiresIn: "8h",
  });
  res
    .cookie("session", token, { ...cookie, maxAge: 28800000 })
    .json({ ok: true });
});
auth.post("/logout", guard(), async (req, res) => {
  if (!res.locals.user.demo)
    await store(User).updateOne(
      { _id: res.locals.user.id },
      { $inc: { version: 1 } },
    );
  res.clearCookie("session", cookie).json({ ok: true });
});
function profile(user: InstanceType<typeof User>) {
  const { _id, name, role, email, department } = user;
  return {
    _id,
    name,
    email,
    role,
    demo: !!user.demo,
    department,
    verified: !!user.verified,
    emailUpdates: !!user.emailUpdates,
    mailEnabled: mailEnabled(),
  };
}
auth.get(
  "/me",
  (_, res, next) => {
    res.set("X-Email-Enabled", String(mailEnabled()));
    next();
  },
  guard(),
  (_, res) => res.json(profile(res.locals.user)),
);
auth.patch("/me", guard(), async (req, res) => {
  requireThat(!res.locals.user.demo, "Shared demo names are fixed", 403);
  const { name } = z.object({ name: label }).strict().parse(req.body);
  const user = await store(User).findByIdAndUpdate(
    res.locals.user.id,
    { name },
    { returnDocument: "after" },
  );
  requireThat(user, "Account unavailable", 404);
  res.json(profile(user));
});
