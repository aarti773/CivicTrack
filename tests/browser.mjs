import { chromium } from "playwright-core";
import express from "express";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const site = express();
const server = site.listen(0, "127.0.0.1");
let browser;
try {
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  process.env.CLIENT_ORIGIN = base;
  process.env.NODE_ENV = "test";
  delete process.env.ENABLE_EMAIL;
  process.env.RESEND_API_KEY = "re_browser_fixture";
  const inbox = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url !== "https://api.resend.com/emails")
      return originalFetch(url, options);
    inbox.push(JSON.parse(options.body).text);
    return new Response("{}", { status: 200 });
  };
  async function latestCode() {
    for (let i = 0; i < 100; i++) {
      const code = inbox.at(-1)?.match(/[a-f0-9]{32}/)?.[0];
      if (code) return code;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    throw Error("Missing test email");
  }
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  await mongoose.connect(db.getUri());
  const { app } = await import("../server/dist/server/app.js");
  app.locals.temporaryPhotos = true;
  const photo = {
    name: "street.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 200, height: 120, channels: 3, background: "#365e8a" },
    })
      .png()
      .toBuffer(),
  };
  site.use(express.static("client/dist"), app);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.route("**://tile.openstreetmap.org/**", (route) => route.abort());
  let releaseSession;
  const pendingSession = new Promise((resolve) => {
    releaseSession = resolve;
  });
  await page.route(
    "**/api/auth/me",
    async (route) => {
      await pendingSession;
      await route.continue();
    },
    { times: 1 },
  );
  await page.goto(base);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Public dashboard");
  await page.getByText("No matching reports.").waitFor();
  const sessionResponse = page.waitForResponse("**/api/auth/me");
  releaseSession();
  assert.equal((await sessionResponse).status(), 401);
  await page.waitForLoadState("networkidle");
  assert.ok(await page.getByText("No matching reports.").isVisible());
  await click("Home");
  assert.equal(await page.getByText("Forgot password?").count(), 0);
  await click("Create a citizen account");
  await page.getByText(/Save your password securely/).waitFor();
  await page.getByLabel("Full name").fill("Browser Tester");
  await page.getByLabel("Email").fill("test@example.org");
  const citizenPassword = randomBytes(16).toString("hex");
  const fillPassword = async (value, label = "Password") => {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(value);
    assert.equal(await field.getAttribute("type"), "password");
    await click("Show password");
    assert.equal(await field.getAttribute("type"), "text");
    await click("Hide password");
    assert.equal(await field.getAttribute("type"), "password");
    assert.ok((await field.inputValue()) === value);
  };
  await fillPassword(citizenPassword);
  await click("Register");
  await page.setViewportSize({ width: 360, height: 800 });
  await click("Profile");
  await page.getByLabel("Name", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Email updates", { exact: true }).count(),
    0,
  );
  await click("Sign out");
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  await page.getByLabel("Email").fill("test@example.org");
  await fillPassword(citizenPassword);
  await click("Sign in");
  await page.getByText(/Notifications.*unread/).waitFor();
  console.log("No-email registration, profile, login and inbox passed");
  process.env.ENABLE_EMAIL = "true";
  await page.reload();
  await click("Profile");
  await page.getByText("Email updates", { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Send verification code");
  await page.getByLabel("One-time code").fill(await latestCode());
  await click("Verify email");
  await click("Turn on email updates");
  await page.getByRole("button", { name: "Turn off email updates" }).waitFor();
  await page.route(
    "**/api/notifications/following",
    (r) => r.fulfill({ status: 503, json: { error: "Simulated outage" } }),
    { times: 1 },
  );
  await click("My reports");
  await page.getByText("Nearby issue alerts").click();
  await click("Retry");
  await page.getByLabel("Ward to follow").waitFor();
  await page.getByText("Nearby issue alerts").click();
  await page.getByText("Find reports").click();
  await page.locator(".filters input[name=ward]").fill("99");
  await click("Filter");
  await page
    .getByText("No reports match your filters.", { exact: false })
    .waitFor();
  await page.getByText("Find reports").click();
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.getByText("Nearby issue alerts").click();
  await page.getByLabel("Ward to follow").fill("14");
  await click("Save alerts");
  await page.getByText("Alert preferences saved").waitFor();
  await page.getByText("Nearby issue alerts").click();
  await click("+ Report issue");
  await page.context().grantPermissions(["geolocation"], { origin: base });
  await page.context().setGeolocation({ latitude: 20.55, longitude: 78.98 });
  await click("Use my location");
  await page.waitForFunction(
    () => document.querySelector("input[type=number]")?.value === "20.55",
  );
  await page.locator("input[name=files]").setInputFiles(photo);
  await page
    .getByLabel("Public safety impact")
    .selectOption("Immediate danger");
  await page.getByLabel("Affected area").selectOption("Multiple wards");
  await page.getByLabel("Ward number").fill("14");
  await page.getByLabel("Description").fill("Street has a deep pothole");
  await page
    .locator(".leaflet-container:visible")
    .first()
    .click({ position: { x: 145, y: 135 } });
  await click("Submit report");
  await page.getByText("Street has a deep pothole").waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector('article img[alt="Issue evidence"]')
        ?.naturalWidth > 0,
  );
  await page.getByText(/Priority · High.*50\/100/).waitFor();
  await page.getByText("Location and history").click();
  await page.getByText("Location and history").click();
  await page.locator("aside").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 375, height: 812 });
  await click("Switch theme");
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await fits();
  await (
    await import("node:fs/promises")
  ).mkdir(".cache/screenshots", { recursive: true });
  await page.screenshot({
    path: ".cache/screenshots/citizen.png",
    fullPage: true,
  });
  await click("Sign out");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  await click("Public dashboard");
  await page.getByText("Reports by ward").waitFor();
  await fits();
  await page.setViewportSize({ width: 1366, height: 900 });
  await click("Switch theme");
  await page.waitForTimeout(1800);
  await page.screenshot({
    path: ".cache/screenshots/public.png",
    fullPage: true,
  });
  const { User } = await import("../server/dist/server/models.js");
  const password = randomBytes(16).toString("hex");
  const email = "staff@example.org";
  const result = await page.request.post(base + "/api/auth/register", {
    data: { email, password, name: "Test Administrator" },
  });
  assert.equal(result.status(), 201);
  await User.updateOne({ email }, { role: "Admin" });
  const officerEmail = "officer@example.org";
  const officerPassword = randomBytes(16).toString("hex");
  const officerAccount = await page.request.post(base + "/api/auth/register", {
    data: {
      email: officerEmail,
      name: "Test Officer",
      password: officerPassword,
    },
  });
  assert.equal(officerAccount.status(), 201);
  delete process.env.ENABLE_EMAIL;
  await click("Home");
  await page.getByLabel("Email").fill(email);
  await fillPassword("incorrect-test-password");
  await click("Sign in");
  await page
    .getByRole("alert")
    .filter({ hasText: "Invalid credentials" })
    .waitFor();
  await fillPassword(password);
  await click("Sign in");
  await page.getByRole("heading", { name: "Service desk" }).waitFor();
  await page.getByText("Override priority", { exact: true }).click();
  await page.getByLabel("Effective priority").selectOption("Critical");
  await page
    .locator("textarea[name=remarks]:visible")
    .fill("School access blocked");
  await click("Priority");
  await page.getByText(/Critical.*admin override/).click();
  await page.getByText(/Suggested level.*High/).waitFor();
  await page.getByText(/Public safety.*Immediate danger.*30/).waitFor();
  await page.getByText(/Critical.*admin override/).click();
  const neighbor = await browser.newContext({ baseURL: base });
  const neighborLogin = {
    email: "neighbor@example.org",
    password: randomBytes(16).toString("hex"),
  };
  assert.equal(
    (
      await neighbor.request.post("/api/auth/register", {
        data: { name: "Nearby resident", ...neighborLogin },
      })
    ).status(),
    201,
  );
  assert.equal(
    (
      await neighbor.request.post("/api/auth/login", {
        data: neighborLogin,
      })
    ).status(),
    200,
  );
  assert.equal(
    (
      await neighbor.request.put("/api/notifications/following", {
        data: { ward: "14" },
      })
    ).status(),
    200,
  );
  await page.getByText("Departments and accounts").click();
  await page.getByText(officerEmail, { exact: true }).waitFor();
  assert.equal(await page.getByText(/Email (un)?verified/).count(), 0);
  await page.getByLabel("New department").fill("Road Maintenance");
  await click("Create department");
  await page.getByText("Department created").waitFor();
  const officerRow = page
    .locator(".account-access")
    .filter({ hasText: officerEmail });
  await officerRow.locator("select").selectOption({ index: 1 });
  await page.getByText("Audit history").click();
  const auditList = page.locator(".audit-list");
  await auditList
    .locator("li")
    .filter({ hasText: "Department created" })
    .filter({ hasText: "Road Maintenance" })
    .waitFor();
  assert.match(await auditList.innerText(), /Test Administrator/);
  assert.doesNotMatch(await auditList.innerText(), /\b[a-f0-9]{24}\b/i);
  assert.ok(await officerRow.locator("select").inputValue());
  await officerRow.getByRole("button", { name: "Save access" }).click();
  await page.getByText("Account updated").waitFor();
  await officerRow.getByText(/Officer reference/).waitFor();
  await auditList
    .locator("li")
    .filter({ hasText: "Account update" })
    .filter({ hasText: "Test Officer" })
    .waitFor();
  await page.setViewportSize({ width: 360, height: 800 });
  await fits();
  await auditList.screenshot({ path: ".cache/screenshots/audit.png" });
  await click("Switch theme");
  await fits();
  await auditList.screenshot({ path: ".cache/screenshots/audit-dark.png" });
  await click("Switch theme");
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByText("Audit history").click();
  process.env.ENABLE_EMAIL = "true";
  await page.getByText("Departments and accounts").click();
  await page.getByText("Service areas and routing").click();
  const area = page
    .locator("details")
    .filter({ has: page.getByText("Service areas and routing") });
  await area.locator("select[name=department]").selectOption({ index: 1 });
  await area.getByLabel("Service ward").fill("15");
  await area
    .locator(".leaflet-container")
    .click({ position: { x: 145, y: 135 } });
  await click("Save service area");
  await page.getByText("Routing rules updated").waitFor();
  await page.getByText("Service areas and routing").click();
  await page.locator("summary").filter({ hasText: "Verify" }).click();
  await click("Verify");
  await page
    .locator("summary")
    .filter({ hasText: "Assign" })
    .waitFor({ state: "visible" });
  const nearbyPage = await neighbor.newPage();
  await nearbyPage.goto("/");
  await nearbyPage.getByText(/Notifications.*1 unread/).click();
  const alert = await nearbyPage
    .getByText(/Area update.*Ward 14.*Verified/)
    .innerText();
  assert.doesNotMatch(
    alert,
    /Browser Tester|test@example.org|deep pothole|CT-/i,
  );
  await neighbor.close();
  await page.locator("aside").waitFor({ state: "hidden" });
  await page.screenshot({
    path: ".cache/screenshots/service.png",
    fullPage: true,
  });
  await page.locator("summary").filter({ hasText: "Assign" }).click();
  await page.getByLabel("Assigned ward").fill("14");
  await page
    .locator("select[name=department]:visible")
    .selectOption({ index: 1 });
  await page.locator("select[name=officer]:visible").selectOption({ index: 1 });
  await click("Assign");
  await page.locator("article small").filter({ hasText: "Assigned" }).waitFor();
  await page.locator("article summary").filter({ hasText: "Assign" }).click();
  assert.equal(await page.getByLabel("Assigned ward").inputValue(), "14");
  assert.ok(
    await page.locator("article select[name=officer]:visible").inputValue(),
  );
  await page.reload();
  await page.locator("article small").filter({ hasText: "Assigned" }).waitFor();
  const assignment = page
    .locator("article summary")
    .filter({ hasText: "Assign" });
  await assignment.click();
  assert.equal(await page.getByLabel("Assigned ward").inputValue(), "14");
  const assignedOfficer = page.locator("article select[name=officer]");
  await assignedOfficer.locator("option").nth(1).waitFor({ state: "attached" });
  assert.ok(await assignedOfficer.inputValue());
  await assignment.click();
  await page.getByText("Department performance").click();
  await page.getByRole("cell", { name: "Road Maintenance" }).waitFor();
  await page.locator("input[name=ward]:visible").fill("99");
  await click("Apply filters");
  await page.getByText("No assigned reports match.").waitFor();
  await click("Clear filters");
  await page.getByRole("cell", { name: "Road Maintenance" }).waitFor();
  await page.setViewportSize({ width: 320, height: 780 });
  await page.waitForFunction(() => {
    const chart = document.querySelector(".recharts-wrapper");
    return chart && chart.getBoundingClientRect().width <= innerWidth;
  });
  await fits();
  assert.ok(
    await page
      .locator(".metrics-table")
      .evaluate((table) => table.scrollWidth <= table.clientWidth + 1),
  );
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByText("Department performance").click();
  const summary = (label) =>
    page.locator("article summary").filter({ hasText: label }).click();
  const login = async (user, pass) => {
    await click("Sign out");
    await page.getByLabel("Email").fill(user);
    await page.getByLabel("Password", { exact: true }).fill(pass);
    await click("Sign in");
    await page.locator("article").first().waitFor();
  };
  const provideProof = async () => {
    await summary("Proof");
    await page.locator("input[type=file]:visible").setInputFiles(photo);
    await page.locator("textarea:visible").fill("Repair inspected on site");
    await click("Proof");
    await page
      .locator("article small")
      .filter({ hasText: "Awaiting confirmation" })
      .waitFor();
  };
  await login(officerEmail, officerPassword);
  assert.equal(await page.getByText("Departments and accounts").count(), 0);
  await summary("Note");
  await page.locator("textarea:visible").fill("Internal inspection notes");
  await click("Note");
  await page.getByText(/Internal inspection notes/).waitFor();
  await summary("Start");
  await click("Start");
  await provideProof();
  await login("test@example.org", citizenPassword);
  assert.equal(await page.getByText(/Internal inspection notes/).count(), 0);
  await summary("Location and history");
  await page.waitForFunction(
    () =>
      document.querySelector('article details img[alt="Issue evidence"]')
        ?.naturalWidth > 0,
  );
  await summary("Request reopening");
  await page.locator("textarea:visible").fill("Repair incomplete");
  await click("Send request");
  await page.getByText("Reopening · Pending").waitFor();
  await login(email, password);
  await summary("Review appeal");
  await page.getByLabel("Decision").selectOption("Approved");
  await page.locator("textarea:visible").fill("Return for inspection");
  await click("Save decision");
  await page.getByText("Reopening · Approved").waitFor();
  await provideProof();
  await login("test@example.org", citizenPassword);
  await summary("Confirm");
  await click("Confirm resolution");
  await page.locator("article small").filter({ hasText: "Resolved" }).waitFor();
  await page.setViewportSize({ width: 768, height: 1024 });
  await fits();
  assert.ok(inbox.some((text) => text.includes("is now Assigned")));
  await click("Sign out");
  await page.setViewportSize({ width: 360, height: 800 });
  await click("Forgot password?");
  await page.getByLabel("Email").fill("test@example.org");
  await click("Send reset code");
  await page.getByLabel("One-time code").fill(await latestCode());
  const replacement = randomBytes(16).toString("hex");
  await fillPassword(replacement, "New password");
  await fits();
  await click("Save new password");
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  await page.getByLabel("Email").fill("test@example.org");
  await page.getByLabel("Password", { exact: true }).fill(replacement);
  await click("Sign in");
  await page.getByRole("button", { name: "My reports" }).waitFor();
  console.log(
    "Email verification, report updates and recovery passed with a local inbox",
  );
  const { seedExamples } = await import("../server/dist/server/samples.js");
  await seedExamples();
  await login("citizen@civictrack.example", "CivicDemo!2026");
  await page.getByText("Shared demo · Citizen").waitFor();
  const sample = page.locator("article").filter({ hasText: "CT-DE000001" });
  await sample.getByText("Delete report", { exact: true }).click();
  await sample.getByLabel("Reason for deletion").fill("Wrong address");
  page.once("dialog", (dialog) => dialog.accept());
  await sample.getByRole("button", { name: "Confirm deletion" }).click();
  await sample.waitFor({ state: "detached" });
  await click("Public dashboard");
  await page.getByText(/All charts use sample reports/).waitFor();
  await page.getByText("Reports by ward").waitFor();
  await login("admin@civictrack.example", "CivicDemo!2026");
  await page.getByText("Deleted reports", { exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await click("Restore report");
  await sample.waitFor();
  await login("officer@civictrack.example", "CivicDemo!2026");
  await page.getByText("Shared demo · Officer").waitFor();
  await page.locator("article").filter({ hasText: "CT-DE000010" }).waitFor();
  assert.equal(
    await page.getByText("Delete report", { exact: true }).count(),
    0,
  );
  console.log(
    "All shared logins, sample dashboard, deletion and restore passed",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Registration, simulated location, map report, responsive views, public analytics, assignment, photos, appeal review and confirmation passed",
  );
} finally {
  await browser?.close();
  server.close();
  await mongoose.disconnect();
  await db.stop();
}
