import { store, isDemo } from "./workspace.js";
import { randomBytes, createHash } from "node:crypto";
import { User } from "./models.js";
export const mailEnabled = () =>
  Boolean(
    !isDemo() &&
    process.env.ENABLE_EMAIL === "true" &&
    process.env.RESEND_API_KEY &&
    (process.env.NODE_ENV !== "production" || process.env.MAIL_FROM),
  );
export async function sendMail(to: string, subject: string, text: string) {
  if (!mailEnabled()) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(7000),
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "onboarding@resend.dev",
        to: [to],
        subject,
        text,
      }),
    });
    if (!response.ok) console.warn("Email rejected", response.status);
    return response.ok;
  } catch {
    console.warn("Email unavailable");
    return false;
  }
}
export const digest = (code: string) =>
  createHash("sha256").update(code).digest("hex");
export async function issueCode(email: string, kind: "verify" | "reset") {
  if (!mailEnabled()) return false;
  const code = randomBytes(16).toString("hex");
  const now = Date.now();
  const user = await store(User).findOneAndUpdate(
    {
      email,
      demo: { $ne: true },
      disabled: false,
      ...(kind === "verify" ? { verified: { $ne: true } } : {}),
      $or: [
        { [kind + ".until"]: { $exists: false } },
        { [kind + ".until"]: { $lte: new Date(now + 14 * 60000) } },
      ],
    },
    {
      $set: {
        [kind]: { hash: digest(code), until: new Date(now + 15 * 60000) },
      },
    },
  );
  if (!user) return false;
  const purpose =
    kind === "verify" ? "Verify your email" : "Reset your password";
  return sendMail(
    email,
    "CivicTrack · " + purpose,
    purpose +
      " in CivicTrack with this one-time code. It expires in 15 minutes.\n\n" +
      code +
      "\n\nNever share this code. Ignore this email if you did not request it.",
  );
}
export async function sendStatus(
  owner: unknown,
  tracking: string,
  status: string,
) {
  if (!mailEnabled() || !owner) return;
  const user = await store(User)
    .findOne({
      _id: owner,
      verified: true,
      emailUpdates: true,
      disabled: false,
    })
    .select("email");
  if (user)
    await sendMail(
      user.email,
      "CivicTrack · Report update",
      tracking +
        " is now " +
        status +
        ". Sign in to CivicTrack for details. Manage email updates in Profile.",
    );
}
