# CivicTrack

[Open CivicTrack](https://civic-track-psi.vercel.app/)

CivicTrack connects residents, department officers and administrators through a shared issue timeline. Residents can submit reports on a map, follow progress and review photographic evidence. Visitors can inspect aggregate performance without signing in.

## Try all three roles

Use the regular sign-in form. These accounts share sample records. Changes are visible to other testers. Use fictional descriptions, sample locations and non-personal photos only.

| Role | Email | Demo password |
| --- | --- | --- |
| Citizen | `citizen@civictrack.example` | `CivicDemo!2026` |
| Officer | `officer@civictrack.example` | `CivicDemo!2026` |
| Admin | `admin@civictrack.example` | `CivicDemo!2026` |

1. As **Citizen**, report a road issue, drop a map pin and note the tracking ID. Expand the priority score to see how it was calculated.
2. Sign out and sign in as **Admin**. Find the report, verify it and assign it to Kabir Singh in Road maintenance. Explore department performance and audit history.
3. As **Officer**, start the assigned work and submit a sample photo and remarks as proof.
4. Return as **Citizen** to confirm the repair or request reopening. An admin reviews each request. Open **Public dashboard** while signed into a demo account to see sample analytics.

The three shared logins are fixed. Demo activity is isolated from live accounts, complaints and photos. Email delivery is disabled. Sign out to see live public statistics.

Citizens can delete their own newly reported complaints. Admins can delete and restore eligible reports. Deleted reports leave active queues and statistics while retaining history and evidence. Linked reports and pending appeals are protected. Restoring preserves the original deadline.

## Local setup

Use Node 22.22 or a compatible newer LTS and npm. Run all commands from the project root.

```sh
npm ci
npm run build
npm run demo
```

Open http://127.0.0.1:4173 and register a citizen account. The demo uses a temporary single-member MongoDB replica set and discards its data on shutdown. The first run may download MongoDB. It does not read the production configuration. Use the normal development setup below for staff administration and Cloudinary. Demo and test runs store converted evidence in the temporary database. Use synthetic photos only. Normal operation uses Cloudinary.

## Development

For a configured database named `civictrack`, run `node scripts/seed-demo.mjs` after building to initialize the shared demo. It creates twelve sample cases, departments and demo accounts in separate `sandbox_` collections. Repeating it leaves existing demonstrations intact.

1. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`.
2. Set `MONGODB_URI` to an Atlas connection string including the database name, or a local replica set. Transactions require a replica set. Grant the application access only to its own database. Restrict network access to the intended hosts.
3. Generate `JWT_SECRET` with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Keep it private. Configure the server-only `CLOUDINARY_URL` from your Cloudinary account.
4. Run `npm run dev`. Visit http://localhost:5173 exactly. Vite proxies relative API calls to `API_PROXY`. The server listens on `PORT`, accepts the exact `CLIENT_ORIGIN` and uses an eight-hour HttpOnly cookie. Logout invalidates all sessions for that account.
5. Register an account you control. Verify the address and account independently before running `npm run admin -- you@example.org`. Sign in again. Create a department, look up another registered account by exact email and assign its officer role. This operation invalidates that account's earlier sessions. Never provision an account solely on the basis of an unverified email.

Use a second browser profile to test role separation. Enter numeric ward codes of one to four digits. Officers see unassigned-to-an-individual work in their department and work assigned to them. Admins can choose an officer from the selected department when assigning a report. Before moving or disabling an officer, reassign their open work.

## Architecture

- `client/src` contains the React app, Axios client, Leaflet maps, Recharts analytics, forms and role-specific views. UI navigation is state-based. The API authorizes each operation.
- `shared/domain.ts` contains categories, severity, lifecycle states and the duplicate radius.
- `server` contains Express routers, Zod schemas, Mongoose models, workflow services and the worker. Users reference departments. Complaints reference users and departments, embed dated history and notes, and have a 2dsphere index. Photo records link opaque keys to uploaders. Audit entries, notifications and SLA overrides use separate collections.
- Reporting, status updates, account administration and escalation use MongoDB transactions. The workflow enforces Reported → Verified → Assigned → In progress → Awaiting confirmation → Resolved. Citizens can request reopening during review or after resolution. Only an admin approval moves a report back to In progress. A denial retains the original status. A pending request prevents confirmation, merging and additional requests. Resolution time includes citizen review.
- A suggestion requires an active report in the same category within 150 m. Suggestions never prevent submission. An admin may merge a newer item into an older matching one. Merged records retain their original history and receive direct parent update notices. The system does not transfer private evidence or grant access to the parent.
- Default deadlines are 168, 96, 48 and 12 hours in increasing severity order. Water and drainage uses half those values. Admin overrides affect future reports. An explicit future deadline resets the escalation flag. An overdue item escalates once per deadline to all enabled administrators and its reporter. The worker checks up to 200 items per pass and retries after 60 seconds, including after restarts. Citizen review remains subject to the deadline.

## Priority, appeals and area alerts

The report form records safety impact and affected area. The server scores severity (5/15/30/40), public safety (0/15/30), affected area (2/6/10/15) and age (3 per full day up to 15). Unspecified impact and area contribute zero. Scores of 25, 50 and 75 start Medium, High and Critical. Scores refresh on retrieval and stop aging at resolution or merge. An admin override changes the displayed level while preserving the calculation and SLA. Overrides and resets require an audited reason.

Reopen requires remarks. Approval returns the report to work with a new deadline based on current SLA rules. The appeal preserves the previous deadline and resolution time. Denial leaves the status unchanged. Review requires an appeal subdocument ID in request, a decision of Approved or Denied and remarks. The owner and admins can see dated requests and decisions. The reviewer ID stays with admins. Priority requires remarks and a level or null to reset.

Citizens can follow one ward and one point within 1 km. Each status change sends at most one area notice per follower, containing ward, category and status only. Alerts exclude the reporter and disabled accounts. Clearing both preferences deletes the subscription. The server stores the chosen point until changed or cleared.

## Routing and department performance

In the admin service desk create departments, then open **Service areas and routing**. Save a department, category, ward, map centre and radius (50–50,000 metres). Each category and ward pair has one rule. These circles approximate service coverage. They are not official ward boundaries. If multiple matching circles contain the report, the nearest centre wins, with ward code breaking ties. Otherwise the category and current ward are checked. If neither match, assignment remains manual. Admins can change either suggested field before confirming. Workload counts all active cases currently assigned to the department. The timeline records the assignment date, department and ward. Only admins see officer and assigning admin IDs there.

The admin performance view filters by current department, current ward and inclusive UTC submission dates. Unassigned and merged reports are excluded. Pending includes all active assigned reports, including those awaiting citizen confirmation. Overdue is the subset past its deadline. Reopened counts distinct reports that returned to work after proof. Mean resolution time includes citizen review. SLA compliance counts resolved reports completed on time without recorded prior misses or escalations, divided by all resolved reports. Both resolution metrics are blank when there are no resolutions. Departments without matching reports are omitted. The public dashboard continues to expose only community aggregates.

## REST API

All paths below are under `/api`. Requests use JSON except for uploads. Use credentials with requests. Errors have an `error` string. Validation, missing authentication, access denial, missing resources and invalid transitions use 400, 401, 403, 404 and 409 respectively.

| Method and path | Use |
| --- | --- |
| GET /health | Process liveness |
| GET /ready | Database readiness, returns 503 when unavailable |
| POST /auth/register, /auth/login, /auth/logout | Register with name, email and password. Login uses email and password. Passwords require 10 characters and at most 72 UTF-8 bytes. |
| GET, PATCH /auth/me | Read profile or update name |
| POST /images, GET /images/:key | Multipart field `photo`. JPEG, WebP or PNG up to 5 MiB and 24 MP. Fetch authorized evidence through a short-lived signed link. |
| POST /complaints | Citizen report with category, severity, description, ward, lat, lng, anonymous and photos (up to three uploaded keys). Returns tracking. |
| GET /complaints | Scoped history. Optional tracking, category, status, ward, from, to, sort and page. Ten per page. |
| POST /complaints/nearby | Citizen lookup by category, lat and lng |
| POST /complaints/:tracking/actions | Supply action. Verify, Start and Confirm need no other fields. Assign takes a department ID and optional officer ID and ward. Proof takes photos and remarks. Note and Reopen take remarks. Deadline takes an ISO UTC due date. Merge takes target tracking ID. |
| GET, PUT /notifications/following | Read or replace optional ward and point (lat, lng). Send an empty object to unsubscribe. |
| GET /notifications, POST /notifications/read | Paged history with unread count, or mark all read |
| GET /admin/users, PATCH /admin/users/:id | Optional exact email and page. Update disabled and optional department. Omitting department restores citizen access. |
| GET, POST /admin/departments | List or create by name |
| GET, PUT /admin/rules | Read overrides or upsert category, severity and hours |
| GET, PUT /admin/areas | List service rules or replace one by category and ward using department, lat, lng and meters |
| DELETE /admin/areas/:id | Remove a routing rule |
| GET /admin/performance | Optional department ID, ward, from and to |
| GET /admin/audit | Newest first, 25 per page |
| GET /public | Optional category, ward, status, from and to. Dates use YYYY-MM-DD and inclusive UTC submission days. |

The public rate divides confirmed resolutions by all filtered reports, including merged submissions. Trends show current pending and overdue counts grouped by submission month, not historical snapshots. The view limits results to 12 matching months, 50 wards and 500 map cells. Cells round coordinates to two decimals and need three reports. This threshold alone cannot guarantee anonymity.

## Checks and screenshots

`npm run check` type-checks all source, `npm run build` produces the client and API, and `npm test` runs integration tests on a disposable replica set. After building, `npm run browser` uses locally installed Chrome via Playwright. Set `BROWSER_CHANNEL=msedge` to use Edge. It blocks external map tiles. The browser suite simulates location and uploads synthetic photos through the API for reporting and resolution. The integration suite checks conversion, access control and workflow decisions. Live Cloudinary delivery and Atlas must be tested separately. Set `MONGOMS_SYSTEM_BINARY` to an existing mongod executable to reuse it.

Screenshots from the browser test use synthetic records. View the [citizen portal](docs/screenshots/citizen.png), [service desk](docs/screenshots/service.png) and [public dashboard](docs/screenshots/public.png).

## Email and recovery

Email delivery is off by default. The email address identifies the account at sign-in. Registration, sign-in, report tracking and in-app notifications work without an email provider. Save your password securely because email recovery is unavailable in this mode.

For an optional email deployment, set `ENABLE_EMAIL=true`, `RESEND_API_KEY` and `MAIL_FROM` on the server with a verified sender domain, then redeploy. Keep secrets out of the client.

When enabled, in Profile, request a verification code, enter it and opt into status updates. Verification is optional for sign-in. Only verified subscribers receive updates for their own report status changes. Delivery is best effort after the database transaction commits. Failed sends do not roll back reports or trigger retries. In-app notifications remain available.

Forgot password accepts an email and returns the same response for existing and unknown addresses. Use the emailed code within 15 minutes. The API stores only code hashes and accepts each code once. Resetting a password verifies the mailbox and revokes previous sessions. Wait one minute before requesting another code. Tests intercept outgoing email locally.

- POST `/api/auth/verification` and `/api/auth/verify` request and redeem a verification code while signed in.
- PATCH `/api/auth/email-updates` accepts a boolean `enabled`.
- POST `/api/auth/forgot` accepts an email. POST `/api/auth/reset` accepts email, code and the new password.

## Deployment

- Deploy from the repository root on Vercel with the supplied vercel.json. Set `MONGOMS_DISABLE_POSTINSTALL=true` during installation. Leave VITE_API_URL unset for same-origin hosting. Only public information belongs in VITE variables.
- Point the API health check to `/api/ready`. Production startup requires an HTTPS client origin, a configured Cloudinary URL and a transaction-capable MongoDB cluster. Verify real image upload and authenticated retrieval with synthetic data before opening access.
- Build the root Dockerfile for a persistent web service. Configure the server variables above with `NODE_ENV=production`, the exact frontend origin without trailing slash and `RUN_WORKER=true` on one always-on instance. Use HTTPS sibling domains under one site, such as app.example.org and api.example.org, for SameSite=Lax cookies. Separate unrelated provider domains will break authenticated requests. Set `TRUST_PROXY_HOPS` only for a known, fixed reverse proxy chain that overwrites forwarded headers. Use a shared limiter before scaling out.
- Provision an admin before enabling escalation. Monitor failed scans, process uptime and overdue counts. Use backups and rehearse restore. The Docker image contains the compiled admin command at `node server/dist/server/bootstrap.js you@example.org`.
- Before launch verify authentication cookies, Atlas transactions and indexes, storage credentials, signed photo retrieval and scheduled alerts in staging. Review map provider capacity and terms. Configure a production tile service if needed. The built-in worker timer needs a persistent process.
- Load testing, optional email delivery checks, retention automation and removal of orphaned uploads are outstanding. Review the [privacy checklist](docs/privacy.md) before handling real resident data.

### Single-project Vercel deployment

Import the repository root. Leave VITE_API_URL unset so the client uses /api on its own origin. The root vercel.json routes API requests to api/index.ts. Set CLIENT_ORIGIN to the exact production HTTPS origin and configure the backend secrets in Vercel. Set RUN_WORKER=false. The function reuses its database connection and does not run the persistent timer.

Generate a separate random CRON_SECRET of at least 32 characters. Configure an external scheduler to POST /api/jobs/escalate every minute with an Authorization header containing `Bearer <CRON_SECRET>`. Keep the secret out of URLs and client variables. Monitor failed runs. Confirm /api/ready, sign-in, photo uploads up to 5 MiB, and one overdue test report before launch. Verify the provider's request size settings and configure a shared rate limiter across function instances.

