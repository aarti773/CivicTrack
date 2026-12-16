import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import express from "express";
const binary = resolve(".cache/mongod.exe");
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  binary: existsSync(binary) ? { systemBinary: binary, version: "8.0.12" } : {},
});
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.NODE_ENV = "development";
process.env.CLIENT_ORIGIN = "http://127.0.0.1:4173";
await mongoose.connect(db.getUri());
const { app } = await import("../server/dist/server/app.js");
const { schedule } = await import("../server/dist/server/worker.js");
app.locals.temporaryPhotos=true
const site = express();
site.use(express.static("client/dist"), app);
const server = site.listen(4173, "127.0.0.1", () =>
  console.log("Temporary CivicTrack session at " + process.env.CLIENT_ORIGIN),
);
const initialScan = schedule();
async function shutdown() {
  server.close();
  await initialScan;
  await mongoose.disconnect();
  await db.stop();
  process.exit(0);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
