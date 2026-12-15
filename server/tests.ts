import sharp from "sharp";

import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { app } from "./app.js";
import { User } from "./models.js";
process.env.JWT_SECRET = "a".repeat(40);
test("CivicTrack integrated workflow", async (t) => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.getUri());
  const citizen = request.agent(app);
  await request(app)
    .post("/api/auth/register")
    .set("Origin", "https://untrusted.invalid")
    .send({})
    .expect(403);
  const login = {
    email: "person@example.org",
    password: "example-long-password",
  };
  await citizen.get("/api/auth/me").expect(401);
  await citizen
    .post("/api/auth/register")
    .send({ ...login, name: "Sam", role: "Admin" })
    .expect(400);
  await citizen
    .post("/api/auth/register")
    .send({ ...login, name: "Sam" })
    .expect(201);
  assert.notEqual(
    (await User.findOne().select("+password"))?.password,
    login.password,
  );
  await citizen
    .post("/api/auth/login")
    .send({ ...login, password: "wrong password" })
    .expect(401);
  await citizen.post("/api/auth/login").send(login).expect(200);
  const me = (await citizen.get("/api/auth/me").expect(200)).body;
  assert.equal(me.role, "Citizen");
  assert.equal(me.password, undefined);
  await citizen.patch("/api/auth/me").send({ name: "Sam Lee" }).expect(200);
  await citizen.post("/api/auth/logout").expect(200);
  await citizen.get("/api/auth/me").expect(401);
});
