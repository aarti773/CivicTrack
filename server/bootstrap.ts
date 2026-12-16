import { config } from "dotenv";
import mongoose from "mongoose";
import { User } from "./models.js";
import { Audit, atomic } from "./workflow.js";
config({ path: "server/.env" });
const email = process.argv[2]?.toLowerCase();
if (!email || !process.env.MONGODB_URI)
  throw Error("Supply the registered email and configure MongoDB");
await mongoose.connect(process.env.MONGODB_URI);
try {
  await atomic(async () => {
    const user = await User.findOneAndUpdate(
      { email, disabled: false, demo: { $ne: true } },
      { role: "Admin", $inc: { version: 1 }, $unset: { reset: 1, verify: 1 } },
    );
    if (!user) throw Error("Account unavailable");
    await Audit.create({
      target: user.id,
      action: "Admin provisioned by operator",
    });
  });
} finally {
  await mongoose.disconnect();
}
