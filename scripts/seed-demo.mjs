import { config } from "dotenv";
import mongoose from "mongoose";
import { seedExamples } from "../server/dist/server/samples.js";
config({ path: "server/.env", quiet: true });
try {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  if (mongoose.connection.name !== "civictrack")
    throw Error("Unexpected database");

  const result = await seedExamples();
  console.log("Demo import", result);
} catch {
  console.error(
    "Demo import failed. Check the CivicTrack database configuration.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
