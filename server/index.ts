import { config } from "dotenv";
import mongoose from "mongoose";
config({ path: "server/.env" });
const { secret } = await import("./auth.js");
secret();
if (!process.env.CLIENT_ORIGIN || !process.env.MONGODB_URI)
  throw Error("Configure server/.env");
await mongoose.connect(process.env.MONGODB_URI);
const { app } = await import("./app.js");
if (process.env.RUN_WORKER === "true")
  void (await import("./worker.js")).schedule();
app.listen(Number(process.env.PORT || 4000), () =>
  console.log("CivicTrack API ready"),
);
