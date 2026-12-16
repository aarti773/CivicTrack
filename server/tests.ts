import { sendMail, sendStatus } from "./mail.js";
import handler from "../api/index.js";
import { configuration } from "./config.js";
import { priority } from "./priority.js";
import { seedExamples } from "./samples.js";
import sharp from "sharp";
import { cleanImage } from "./images.js";
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { escalate } from "./worker.js";
import { Issue, report } from "./issues.js";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { app } from "./app.js";
import { User } from "./models.js";
delete process.env.RESEND_API_KEY;
delete process.env.ENABLE_EMAIL;
test("Email stays disabled even when an old provider key is present", async (t) => {
  process.env.RESEND_API_KEY = "unused";
  t.after(() => {
    delete process.env.RESEND_API_KEY;
  });
  const http = t.mock.method(globalThis, "fetch", async () => new Response());
  assert.equal(await sendMail("user@example.org", "Test", "Test"), false);
  await request(app)
    .post("/api/auth/forgot")
    .send({ email: "user@example.org" })
    .expect(503);
  assert.equal(http.mock.callCount(), 0);
});
process.env.JWT_SECRET = "a".repeat(40);
test("Reject insecure production configuration and redact credentials", () => {
  const env = {
    NODE_ENV: "production",
    CLIENT_ORIGIN: "https://app.example.org",
    JWT_SECRET: "a".repeat(40),
    CLOUDINARY_URL: "cloudinary://key:temporary@account",
    MONGODB_URI: "mongodb://example.invalid/demo",
  };
  assert.equal(configuration(env).RUN_WORKER, "false");
  assert.throws(
    () => configuration({ ...env, CLIENT_ORIGIN: "http://app.example.org" }),
    /HTTPS/,
  );
  assert.throws(
    () => configuration({ ...env, CLOUDINARY_URL: "" }),
    /CLOUDINARY_URL/,
  );
  assert.throws(
    () => configuration({ ...env, TRUST_PROXY_HOPS: "-1" }),
    /TRUST_PROXY_HOPS/,
  );
  assert.throws(
    () => configuration({ ...env, JWT_SECRET: "short" }),
    (e) =>
      e instanceof Error &&
      !e.message.includes("short") &&
      e.message.includes("JWT_SECRET"),
  );
});
test("Image conversion strips metadata and rejects mismatched MIME", async () => {
  const buffer = await sharp({
    create: { width: 12, height: 12, channels: 3, background: "red" },
  })
    .png()
    .withMetadata()
    .toBuffer();
  const file = { buffer, mimetype: "image/png" } as Express.Multer.File;
  const meta = await sharp(await cleanImage(file)).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.exif, undefined);
  await assert.rejects(cleanImage({ ...file, mimetype: "image/jpeg" }));
});
test("CivicTrack integrated workflow", async (t) => {
  await request(app).get("/api/ready").expect(503);
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  process.env.MONGODB_URI = db.getUri();
  process.env.CLIENT_ORIGIN = "https://example.org";
  process.env.NODE_ENV = "test";
  await request(handler).get("/api/public?path=public&ward=14").expect(200);
  await request(handler).get("/api/public?path=public&extra=1").expect(400);
  const deployed: typeof handler = (req, res) => {
    const params = new URL(req.url!, "https://example.org").searchParams;
    Object.assign(req, {
      query: { ...Object.fromEntries(params), path: "public" },
    });
    return handler(req, res);
  };
  await request(deployed).get("/api/public").expect(200);
  await request(deployed).get("/api/public?extra=1").expect(400);
  await request(app).get("/api/ready").expect(200);
  app.locals.temporaryPhotos = true;
  const citizen = request.agent(handler);
  const bytes = await sharp({
    create: { width: 40, height: 40, channels: 3, background: "navy" },
  })
    .png()
    .toBuffer();
  async function uploadPhoto(agent: typeof citizen) {
    const response = await agent
      .post("/api/images")
      .attach("photo", bytes, "evidence.png")
      .expect(201);
    return response.body.key as string;
  }
  await request(app)
    .post("/api/images")
    .attach("photo", bytes, "test.png")
    .expect(401);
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
  await citizen.get("/api/complaints?path=complaints&page=1").expect(200);
  await citizen.get("/api/notifications?path=notifications&page=1").expect(200);
  await citizen.get("/api/complaints?path=complaints&page=0").expect(400);
  const me = (await citizen.get("/api/auth/me").expect(200)).body;
  assert.equal(me.role, "Citizen");
  assert.equal(me.password, undefined);
  assert.equal(me.version, undefined);
  await citizen.patch("/api/auth/me").send({ name: "Sam Lee" }).expect(200);
  const data = {
    category: "Roads",
    severity: "High",
    safety: "Possible injury",
    area: "Street",
    description: "Broken paving on corner",
    ward: "12",
    lng: 77,
    lat: 20,
    anonymous: true,
    photos: [],
  };
  await citizen
    .post("/api/complaints")
    .send({ ...data, lat: 120 })
    .expect(400);
  await citizen
    .post("/api/images")
    .attach("photo", Buffer.from("invalid"), "image.png")
    .expect(400);
  const sourcePhoto = await uploadPhoto(citizen);
  await citizen.get("/api/images/" + sourcePhoto).expect(404);
  const id = (
    await citizen
      .post("/api/complaints")
      .send({ ...data, photos: [sourcePhoto] })
      .expect(201)
  ).body.tracking;
  const result = (await citizen.get("/api/complaints").expect(200)).body
    .items[0];
  assert.equal(result.tracking, id);
  assert.deepEqual(result.location.coordinates, [77, 20]);
  assert.equal(result.owner, undefined);
  const other = request.agent(app),
    second = { ...login, email: "other@example.org" };
  await other
    .post("/api/auth/register")
    .send({ ...second, name: "Alex" })
    .expect(201);
  await other.post("/api/auth/login").send(second).expect(200);
  assert.equal((await other.get("/api/complaints")).body.total, 0);
  await citizen
    .get("/api/images/" + sourcePhoto)
    .expect("Content-Type", /image\/jpeg/)
    .expect(200);
  await other.get("/api/images/" + sourcePhoto).expect(404);
  await other
    .post("/api/complaints")
    .send({ ...data, photos: [sourcePhoto] })
    .expect(400);
  const admin = request.agent(app),
    adminLogin = { ...login, email: "admin@example.org" };
  await admin
    .post("/api/auth/register")
    .send({ ...adminLogin, name: "Admin" })
    .expect(201);
  await User.updateOne({ email: adminLogin.email }, { role: "Admin" });
  await admin.post("/api/auth/login").send(adminLogin).expect(200);
  await t.test(
    "Public demo roles share a sandbox and cannot reach live records",
    async () => {
      assert.equal((await seedExamples()).total, 12);
      assert.equal((await seedExamples()).created, false);
      const [resident, worker, manager] = await Promise.all(
        ["citizen", "officer", "admin"].map(async (role) => {
          const agent = request.agent(app);
          await agent
            .post("/api/auth/login")
            .send({
              email: role + "@civictrack.example",
              password: "CivicDemo!2026",
            })
            .expect(200);
          assert.equal((await agent.get("/api/auth/me")).body.demo, true);
          return agent;
        }),
      );
      const root = "/api/complaints";
      const [live, simulation] = await Promise.all([
        admin.get(root),
        manager.get(root),
      ]);
      assert.equal(live.body.total, 1);
      assert.equal(simulation.body.total, 12);
      assert.equal((await worker.get(root)).body.total, 2);
      assert.equal(
        (await resident.get("/api/public/demo").expect(200)).body.stats[0]
          .total,
        12,
      );
      await citizen.get("/api/public/demo").expect(403);
      assert.equal(
        (await manager.get("/api/admin/performance").expect(200)).body.length,
        3,
      );
      const people = (await manager.get("/api/admin/users")).body.users;
      assert.ok(
        people.every((u: { email: string }) =>
          u.email.endsWith("@civictrack.example"),
        ),
      );
      await manager
        .patch("/api/admin/users/" + me._id)
        .send({ disabled: true })
        .expect(404);
      await manager.get("/api/images/" + sourcePhoto).expect(404);
      await manager
        .delete(root + "/" + id)
        .send({ reason: "Wrong collection" })
        .expect(404);
      const photo = await uploadPhoto(resident);
      const path =
        root +
        "/" +
        (
          await resident
            .post(root)
            .send({ ...data, photos: [photo] })
            .expect(201)
        ).body.tracking;
      await resident.get("/api/images/" + photo).expect(200);
      await admin.get("/api/images/" + photo).expect(404);
      await worker.delete(path).send({ reason: "Test removal" }).expect(403);
      await resident
        .delete(path)
        .send({ reason: "Wrong location" })
        .expect(200);
      await resident.get("/api/images/" + photo).expect(404);
      await resident.post(path + "/restore").expect(403);
      await manager.post(path + "/restore").expect(200);
      await manager
        .post(path + "/actions")
        .send({ action: "Verify" })
        .expect(200);
      await resident.delete(path).send({ reason: "Too late" }).expect(409);
      await manager.delete(path).send({ reason: "Test cleanup" }).expect(200);
      await manager
        .delete(root + "/CT-DE000005")
        .send({ reason: "Pending appeal" })
        .expect(409);
      await manager
        .post(root + "/CT-DE000010/actions")
        .send({ action: "Note", remarks: "On site" })
        .expect(200);
      assert.equal((await admin.get(root)).body.total, 1);
      assert.equal((await admin.get(root + "/deleted")).body.items.length, 0);
      assert.equal((await manager.get(root + "/deleted")).body.items.length, 1);
    },
  );
  await citizen.get("/api/admin/users").expect(403);
  const change = (
    agent: typeof citizen,
    action: string,
    data = {},
    code = 200,
  ) =>
    agent
      .post("/api/complaints/" + id + "/actions")
      .send({ action, ...data })
      .expect(code);
  await change(citizen, "Verify", {}, 403);
  await change(admin, "Start", {}, 409);
  await admin
    .put("/api/admin/rules")
    .send({ category: "Roads", severity: "High", hours: 2 })
    .expect(200);
  const dup = (await citizen.post("/api/complaints").send(data).expect(201))
    .body.tracking;
  const doc = await Issue.findOne({ tracking: dup });
  assert.ok(doc && Math.abs(doc.due.getTime() - Date.now() - 7200000) < 30000);
  const near = { category: data.category, lat: data.lat, lng: data.lng };
  assert.equal(
    (await citizen.post("/api/complaints/nearby").send(near)).body.length,
    2,
  );
  assert.equal(
    (await citizen.post("/api/complaints/nearby").send({ ...near, lat: 21 }))
      .body.length,
    0,
  );
  await admin
    .post("/api/complaints/" + dup + "/actions")
    .send({ action: "Merge", target: id })
    .expect(200);
  await Issue.updateOne({ tracking: id }, { due: new Date(0) });
  const job = () => request(app).post("/api/jobs/escalate");
  delete process.env.CRON_SECRET;
  await job().expect(401);
  process.env.CRON_SECRET = "x".repeat(40);
  await job()
    .set("Authorization", "Bearer " + "y".repeat(40))
    .expect(401);
  await job()
    .set("Authorization", "Bearer " + process.env.CRON_SECRET)
    .expect(200, { escalated: 1, demoEscalated: 2 });
  delete process.env.CRON_SECRET;
  assert.equal(await escalate(), 0);
  assert.equal((await admin.get("/api/notifications")).body.unread, 1);
  await admin.post("/api/notifications/read").expect(200);
  assert.equal((await admin.get("/api/notifications")).body.unread, 0);
  const getItem = async (agent: typeof citizen) =>
    (await agent.get("/api/complaints?tracking=" + id).expect(200)).body
      .items[0];
  const original = await getItem(citizen);
  assert.equal(original.priority.score, 51);
  assert.equal(original.priority.suggested, "High");
  assert.equal(
    priority(doc, doc.createdAt.getTime() + 10 * 86400000).score,
    66,
  );
  await citizen
    .post("/api/complaints")
    .send({ ...data, safety: "Invalid" })
    .expect(400);
  await change(
    citizen,
    "Priority",
    { level: "Critical", remarks: "Danger" },
    403,
  );
  await change(admin, "Priority", { level: "Critical", remarks: " " }, 400);
  await change(admin, "Priority", {
    level: "Critical",
    remarks: "School crossing",
  });
  assert.match(
    (await admin.get("/api/admin/audit")).body[0].detail,
    /School crossing/,
  );
  assert.equal((await getItem(citizen)).priority.level, "Critical");
  await change(admin, "Priority", { level: null, remarks: "Hazard cleared" });
  assert.equal((await getItem(citizen)).priority.level, "High");
  const following = "/api/notifications/following";
  await admin.put(following).send({ ward: "12" }).expect(403);
  await other
    .put(following)
    .send({ point: { lat: 91, lng: 77 } })
    .expect(400);
  await other
    .put(following)
    .send({ ward: "12", point: { lat: 20, lng: 77 } })
    .expect(200);
  assert.deepEqual((await other.get(following)).body.point, {
    lat: 20,
    lng: 77,
  });
  await change(admin, "Verify");
  const updates = async () =>
    (await other.get("/api/notifications")).body.items.map(
      (n: { message: string }) => n.message,
    );
  assert.deepEqual(await updates(), [
    "Area update · Ward 12 · Roads · Verified",
  ]);
  await other.put(following).send({ ward: "12" }).expect(200);
  await change(
    admin,
    "Assign",
    { department: "000000000000000000000000" },
    400,
  );
  assert.deepEqual((await other.get(following)).body, { ward: "12" });
  await other.put(following).send({}).expect(200);
  assert.deepEqual((await other.get(following)).body, {});
  const department = (
    await admin
      .post("/api/admin/departments")
      .send({ name: "Works" })
      .expect(201)
  ).body._id;
  const zone = {
    department,
    ward: "15",
    category: "Roads",
    lat: 20,
    lng: 77,
    meters: 500,
  };
  const areas = "/api/admin/areas",
    perf = "/api/admin/performance";
  await citizen.get(perf).expect(403);
  await citizen.put(areas).send(zone).expect(403);
  await admin
    .put(areas)
    .send({ ...zone, meters: 0 })
    .expect(400);
  await admin
    .put(areas)
    .send({ ...zone, lat: 21 })
    .expect(200);
  assert.equal((await getItem(admin)).routing.department, undefined);
  await admin.put(areas).send(zone).expect(200);
  const routing = (await getItem(admin)).routing;
  assert.equal(routing.ward, "15");
  assert.equal(routing.department, department);
  assert.equal((await getItem(citizen)).routing, undefined);
  await other
    .put(following)
    .send({ point: { lat: 20.002, lng: 77 } })
    .expect(200);
  const alt = (
    await admin
      .post("/api/admin/departments")
      .send({ name: "Emergency Works" })
      .expect(201)
  ).body._id;
  await change(admin, "Assign", { department: alt, ward: "bad" }, 400);
  await change(admin, "Assign", { department: alt, ward: "16" });
  assert.equal(
    (await updates())[0],
    "Area update · Ward 16 · Roads · Assigned",
  );
  await other
    .put(following)
    .send({ point: { lat: 21, lng: 77 } })
    .expect(200);
  const officer = (await other.get("/api/auth/me")).body._id;
  await change(admin, "Assign", { department, officer }, 400);
  await admin
    .patch("/api/admin/users/" + officer)
    .send({ department, disabled: false })
    .expect(200);
  await other.get("/api/auth/me").expect(401);
  await other.post("/api/auth/login").send(second).expect(200);
  await change(other, "Start", {}, 404);
  await change(admin, "Assign", { department, officer, ward: "12" });
  const history = (await getItem(admin)).timeline.filter(
    (a: { assignedTo?: string }) => a.assignedTo,
  );
  assert.deepEqual(
    history.map((a: { ward: string }) => a.ward),
    ["16", "12"],
  );
  assert.equal(history[1].officer, officer);
  await admin
    .patch("/api/admin/users/" + officer)
    .send({ department, disabled: true })
    .expect(409);
  await citizen.get("/api/admin/departments").expect(403);
  assert.equal((await getItem(citizen)).timeline.at(-1).officer, undefined);
  const workloads = (await admin.get("/api/admin/departments")).body;
  assert.deepEqual(
    workloads.find((d: { _id: string }) => d._id === department).officers,
    [{ _id: officer, name: "Alex" }],
  );
  assert.equal(
    workloads.find((d: { _id: string }) => d._id === department).workload,
    1,
  );
  assert.equal(
    workloads.find((d: { _id: string }) => d._id === alt).workload,
    0,
  );
  await other.get(perf).expect(403);
  const row = (
    await admin.get(perf).query({ department, ward: "12" }).expect(200)
  ).body[0];
  assert.equal(row.pending, 1);
  assert.equal(row.overdue, 1);
  assert.equal(row.compliance, null);
  assert.equal(row.hours, null);
  assert.deepEqual((await admin.get(perf).query({ ward: "16" })).body, []);
  assert.deepEqual((await admin.get(perf).query({ department: alt })).body, []);
  assert.deepEqual(
    (await admin.get(perf).query({ to: "2000-01-01" })).body,
    [],
  );
  await admin
    .get(perf)
    .query({ from: "2025-01-01", to: "2024-01-01" })
    .expect(400);
  await change(other, "Start");
  await change(other, "Note", { remarks: "Staff only" });
  assert.equal(
    (await citizen.get("/api/complaints")).body.items[0].notes,
    undefined,
  );
  const key = await uploadPhoto(other);
  await change(
    other,
    "Proof",
    { photos: [sourcePhoto], remarks: "Fixed" },
    400,
  );
  await change(other, "Proof", { photos: [key], remarks: "Fixed" });
  const proof = await citizen.get("/api/images/" + key).expect(200);
  assert.equal((await sharp(proof.body).metadata()).format, "jpeg");
  await change(other, "Confirm", {}, 403);
  await change(citizen, "Reopen", { remarks: "Still broken" });
  const pending = (await getItem(citizen)).appeals[0];
  assert.equal((await getItem(citizen)).status, "Awaiting confirmation");
  assert.equal((await getItem(other)).appeals, undefined);
  await change(citizen, "Confirm", {}, 409);
  await change(citizen, "Reopen", { remarks: "Duplicate" }, 409);
  const approve = {
    request: pending._id,
    decision: "Approved",
    remarks: "Inspection needed",
  };
  await change(other, "Review", approve, 403);
  await change(citizen, "Review", approve, 403);
  await change(admin, "Review", approve);
  const renewed = await getItem(citizen);
  assert.equal(Date.parse(renewed.appeals[0].priorDue), 0);
  assert.equal(renewed.appeals[0].nextDue, renewed.due);
  assert.ok(Math.abs(Date.parse(renewed.due) - Date.now() - 7200000) < 30000);
  assert.equal(await escalate(), 0);
  await change(admin, "Review", approve, 409);
  assert.equal((await getItem(citizen)).status, "In progress");
  await change(other, "Proof", { photos: [key], remarks: "Fixed again" });
  await change(citizen, "Confirm");

  assert.equal((await admin.get("/api/admin/audit")).body[0].action, "Confirm");
  await change(citizen, "Reopen", { remarks: "Again" });
  const appeal = (await getItem(admin)).appeals[1];
  await change(admin, "Review", {
    request: appeal._id,
    decision: "Denied",
    remarks: "Repair verified",
  });
  const measured = (await admin.get(perf).expect(200)).body[0];
  assert.equal(measured.reopened, 1);
  assert.equal(measured.compliance, 0);
  assert.equal(measured.resolved, 1);
  assert.equal(measured.pending, 0);
  assert.equal(measured.name, "Works");
  assert.equal(typeof measured.hours, "number");
  const areaId = (await admin.get(areas)).body[0]._id;
  await admin.delete(areas + "/" + areaId).expect(200);
  assert.deepEqual((await admin.get(areas)).body, []);
  const final = await getItem(citizen);
  assert.equal(final.due, renewed.due);
  assert.equal(final.escalations.length, 1);
  assert.equal(final.status, "Resolved");
  assert.deepEqual(
    final.appeals.map((a: { decision: string }) => a.decision),
    ["Approved", "Denied"],
  );
  assert.equal(final.appeals[1].reviewer, undefined);
  assert.equal(final.appeals[1].response, "Repair verified");
  await request(app)
    .get("/api/public?from=2025-09-01&to=2025-01-01")
    .expect(400);
  const publicResult = (
    await request(app).get("/api/public?ward=12").expect(200)
  ).body;
  assert.equal(publicResult.stats[0].resolved, 1);
  assert.equal(publicResult.cells.length, 0);
  assert.deepEqual(publicResult.wards, [{ _id: "12", count: 2 }]);
  for (const value of [
    login.email,
    id,
    data.description,
    me._id,
    key,
    "Staff only",
    "coordinates",
    "owner",
  ])
    assert.ok(!JSON.stringify(publicResult).includes(value));
  await request(app)
    .get("/api/public?tracking=" + id)
    .expect(400);
  const reportAudit = (await admin.get("/api/admin/audit")).body.find(
    (a: { action: string }) => a.action === "Report",
  );
  assert.equal(reportAudit.actor, undefined);
  assert.equal(reportAudit.actorName, "Anonymous citizen");
  await citizen.get("/api/admin/audit").expect(403);
  const sampleTime = new Date("2025-04-01T00:00:00Z");
  await Issue.create({
    ...report.parse(data),
    owner: me._id,
    department,
    location: { type: "Point", coordinates: [77, 20] },
    status: "Resolved",
    createdAt: sampleTime,
    resolvedAt: new Date(+sampleTime + 7200000),
    due: new Date(+sampleTime + 10800000),
  });
  const sample = (
    await admin
      .get(perf)
      .query({ from: "2025-04-01", to: "2025-04-01" })
      .expect(200)
  ).body[0];
  assert.equal(sample.hours, 2);
  assert.equal(sample.compliance, 100);
  assert.equal(sample.reopened, 0);
  await t.test(
    "Email verification, consent and single-use password recovery",
    async (t) => {
      process.env.ENABLE_EMAIL = "true";
      process.env.RESEND_API_KEY = "re_test_only";
      t.after(() => {
        delete process.env.ENABLE_EMAIL;
        delete process.env.RESEND_API_KEY;
      });
      const messages: string[] = [];
      t.mock.method(
        globalThis,
        "fetch",
        async (_: unknown, options: RequestInit) => {
          messages.push(JSON.parse(String(options.body)).text);
          return new Response("{}", { status: 200 });
        },
      );
      const person = request.agent(app);
      const email = "mail-test@example.org",
        password = "temporary-fixture";
      await person
        .post("/api/auth/register")
        .send({ name: "Recovery tester", email, password })
        .expect(201);
      await person
        .post("/api/auth/login")
        .send({ email, password })
        .expect(200);
      const id = (await person.get("/api/auth/me")).body._id;
      const enable = "/api/auth/email-updates";
      await person.patch(enable).send({ enabled: true }).expect(403);
      await person.post("/api/auth/verification").expect(200);
      const listed = (
        await admin.get("/api/admin/users").query({ email }).expect(200)
      ).body.users[0];
      assert.equal(listed.email, email);
      for (const field of [
        "verify",
        "reset",
        "version",
        "password",
        "emailUpdates",
      ])
        assert.equal(field in listed, false);
      const token = () => messages.at(-1)!.match(/[a-f0-9]{32}/)![0];
      const code = token();
      await person.post("/api/auth/verify").send({ code }).expect(200);
      await person.post("/api/auth/verify").send({ code }).expect(400);
      await sendStatus(id, "CT-12345678", "Verified");
      assert.equal(messages.length, 1);
      await person.patch(enable).send({ enabled: true }).expect(200);
      await sendStatus(id, "CT-12345678", "Assigned");
      assert.match(messages[1], /Assigned/);
      await person.patch(enable).send({ enabled: false }).expect(200);
      await sendStatus(id, "CT-12345678", "Resolved");
      assert.equal(messages.length, 2);
      const forgot = "/api/auth/forgot",
        reset = "/api/auth/reset";
      await person
        .post(forgot)
        .send({ email: "absent@example.org" })
        .expect(202);
      async function getCode() {
        const before = messages.length;
        await person.post(forgot).send({ email }).expect(202);
        for (let i = 0; i < 100 && before === messages.length; i++)
          await new Promise((r) => setTimeout(r, 10));
        assert.equal(messages.length, before + 1);
        return { email, password: "updated-fixture", code: token() };
      }
      const expired = await getCode();
      await User.updateOne({ email }, { $set: { "reset.until": new Date(0) } });
      await person.post(reset).send(expired).expect(400);
      const valid = await getCode();
      await person.post(reset).send(valid).expect(200);
      await person.post(reset).send(valid).expect(400);
      await person.get("/api/auth/me").expect(401);
      await person
        .post("/api/auth/login")
        .send({ email, password: valid.password })
        .expect(200);
    },
  );
  await citizen.post("/api/auth/logout").expect(200);
  await citizen.get("/api/auth/me").expect(401);
});
