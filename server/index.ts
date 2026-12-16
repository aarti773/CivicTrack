import { connectDatabase } from "./database.js";
import { config } from "dotenv";
import mongoose from "mongoose";
import { configuration } from "./config.js";

config({ path: "server/.env", quiet: true });
const settings = configuration(process.env);
const { app } = await import("./app.js");
try {
  await connectDatabase(settings.MONGODB_URI);
} catch {
  console.error(
    "MongoDB unavailable. Check credentials, network access and replica set support.",
  );
  await mongoose.disconnect();
  process.exit(1);
}
const server = app.listen(settings.PORT, () =>
  console.log("CivicTrack API ready"),
);
if (settings.RUN_WORKER === "true")
  void (await import("./worker.js")).schedule();
function shutdown() {
  server.close(async () => {
    await mongoose.disconnect();
  });
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
