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
    const user = await User.findOne({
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
  };
export const auth = Router();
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
auth.post("/register", limit, async (req, res) => {
  const data = credentials.extend({ name: label }).parse(req.body);
  await User.create({
    ...data,
    password: await bcrypt.hash(data.password, 12),
  });
  res.status(201).json({ ok: true });
});
auth.post("/login", limit, async (req, res) => {
  const data = credentials.parse(req.body);
  const user = await User.findOne({
    email: data.email,
    disabled: false,
  }).select("+password");
  requireThat(
    user && (await bcrypt.compare(data.password, user.password)),
    "Invalid credentials",
    401,
  );
  const token = jwt.sign({ version: user.version }, secret(), {
    subject: user.id,
    expiresIn: "8h",
  });
  res
    .cookie("session", token, { ...cookie, maxAge: 28800000 })
    .json({ ok: true });
});
auth.post("/logout", guard(), async (req, res) => {
  await User.updateOne({ _id: res.locals.user.id }, { $inc: { version: 1 } });
  res.clearCookie("session", cookie).json({ ok: true });
});
auth.get("/me", guard(), (_, res) => res.json(res.locals.user));
auth.patch("/me", guard(), async (req, res) => {
  const { name } = z.object({ name: label }).strict().parse(req.body);
  res.json(
    await User.findByIdAndUpdate(
      res.locals.user.id,
      { name },
      { returnDocument: "after" },
    ),
  );
});
