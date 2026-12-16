import { config } from "dotenv";
import mongoose from "mongoose";
import { configuration } from "./config.js";

config({ path: "server/.env", quiet: true });
const settings = configuration(process.env);
try {
  await mongoose.connect(settings.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error("Transactions require a replica set");
} catch {
  console.error(
    "MongoDB unavailable. Check credentials, network access and replica set support.",
  );
  await mongoose.disconnect();
  process.exit(1);
}
const { app } = await import("./app.js");
await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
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
