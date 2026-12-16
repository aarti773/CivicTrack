<h1 align="center">CivicTrack</h1>
<p align="center">Report a neighbourhood issue on a map, follow the repair and check the evidence before closing it.</p>
<p align="center"><a href="https://civic-track-psi.vercel.app/"><strong>Open live app ↗</strong></a> · <a href="#demo-accounts">Demo accounts</a> · <a href="#features-by-role">Features by role</a> · <a href="#architecture">Architecture</a> · <a href="docs/technical-guide.md">Developer guide</a></p>

[![Sample dashboard with resolution time and monthly pending and overdue reports](docs/screenshots/trends.png)](https://civic-track-psi.vercel.app/)

## Demo accounts

[Sign in](https://civic-track-psi.vercel.app/) with any demo account. Open **Public dashboard** while signed in to see sample charts like the one above. Sign out for live community statistics.

| Role | Email | Password | First thing to try |
| --- | --- | --- | --- |
| Citizen | `citizen@civictrack.example` | `CivicDemo!2026` | Expand a report’s priority score |
| Officer | `officer@civictrack.example` | `CivicDemo!2026` | Find work in progress |
| Admin | `admin@civictrack.example` | `CivicDemo!2026` | Compare departments |
| Visitor | No login needed | — | Filter **Public dashboard** by ward |

> Demo accounts share a separate set of editable reports. Other testers can see your changes. Use fictional details, sample locations and non-personal photos. Email delivery and password recovery are off.

## Features by role

| [Citizen · My reports](docs/screenshots/citizen-desk.png) | [Officer · Service desk](docs/screenshots/officer-desk.png) |
| --- | --- |
| ![Citizen tracking a road issue](docs/screenshots/citizen-desk.png) | ![Officer queue with deadlines and work totals](docs/screenshots/officer-desk.png) |
| **[Admin · Operations](docs/screenshots/admin-desk.png)** | **[Visitor · Public dashboard](docs/screenshots/dashboard.png)** |
| ![Admin controls for accounts, routing and deadlines](docs/screenshots/admin-desk.png) | ![Public dashboard filters shown with sample data](docs/screenshots/dashboard.png) |

### Citizen

- **Report an issue.** Drop a pin or use device location. Choose a ward, category and severity, describe the safety impact and affected area, add up to three private photos and optionally report anonymously.
- **Check nearby duplicates.** See active issues in the same category within 150 m. You can still submit a new report.
- **Track progress.** Search by tracking ID, filter and sort reports, inspect the map, timeline, priority breakdown and deadline, or delete your own report while it is still *Reported*.
- **Follow an area.** Subscribe to a ward or a 1 km radius around a selected point. Read status changes in the inbox, mark alerts as read or unsubscribe.
- **Review the repair.** Check the officer’s photos and remarks. Confirm the fix or request reopening with a reason, including after resolution. Follow the decision in the report history.

### Officer

- **Plan work.** See personal assignments and unclaimed work in your department. Filter the queue and check priority, deadlines and escalations.
- **Document repairs.** Inspect location and evidence, start work, add internal notes and submit a completion photo with remarks for citizen review. Resume work on approved appeals.

### Admin

| Task | Controls |
| --- | --- |
| Review intake | Verify complaints and merge duplicates while preserving history and updates for the original reporters. |
| Set priority | Inspect points for severity, public safety, affected area and age. Override or reset the suggested level with an audited reason. |
| Route work | Configure coverage by category, ward and map radius. Compare workloads, adjust department or ward suggestions, choose an officer and track assignments. |
| Manage deadlines | Set service-level agreement (SLA) rules by category and severity. Extend individual deadlines. Overdue reports automatically alert admins and the reporter. |
| Review appeals | Approve or deny with remarks. Approval returns the issue to work with a new deadline. Denial preserves its status. |
| Manage access | Create departments, find accounts by email, assign officer roles, change departments and disable or restore access. |
| Recover reports | Inspect audit history, delete eligible reports and restore them with their original deadlines. Linked reports and pending appeals are protected. |
| Compare teams | Filter database results by department, ward and date. Compare average resolution time, SLA compliance, pending, overdue and reopened cases. |

![Department performance charts and results for shared demo reports](docs/screenshots/performance.png)

### Public dashboard

Explore totals, resolution rates, average turnaround, monthly backlog, overdue trends and ward counts. Filter by date, status, category or ward. The map groups at least three reports per rounded location and keeps reporter details and private evidence out of public results.

**Across the app** · Mobile layouts, light and dark themes, registration, password visibility controls, profile editing and an in-app inbox for signed-in users.

## Try one case from start to finish

1. **Citizen** · Report a road issue and copy its tracking ID.
2. **Admin** · Find the ID, verify the report and assign it to **Kabir Singh** in **Road maintenance**.
3. **Officer** · Start work and submit a sample repair photo and remarks.
4. **Citizen** · Confirm the repair or request another review. Switch to **Admin** to decide the appeal.

## Architecture

```mermaid
flowchart LR
  UI["React web app"] -->|/api| API["Express API on Vercel"]
  UI -->|Map tiles| Map["OpenStreetMap"]
  Job["cron-job.org"] -->|Every minute| API
  API -->|Reports, history and analytics| DB[("MongoDB Atlas")]
  API -->|Private photos| Media["Cloudinary"]
  classDef core fill:#192b43,color:#fff,stroke:#192b43
  classDef service fill:#f7f3eb,color:#192b43,stroke:#a43c20
  class UI,API core
  class Map,Job,DB,Media service
```

The API checks roles and workflow transitions. Shared demo accounts use isolated MongoDB collections, including separate photo storage.

### Tech stack

| Layer | Tools |
| --- | --- |
| Interface | React 19 · TypeScript · Vite · Tailwind CSS · Lucide |
| Maps and charts | Leaflet · OpenStreetMap · Recharts |
| API and authentication | Node.js · Express 5 · Zod · bcryptjs · JWT in HttpOnly cookies |
| Data and images | MongoDB Atlas · Mongoose · Sharp · Cloudinary |
| Tests and hosting | Node test runner · Supertest · MongoDB Memory Server · Playwright · Vercel · Docker |

## Run locally

With Node.js 22.22 and npm, run these commands from the repository root.

```sh
npm ci
npm run build
npm run demo
```

Open [localhost](http://127.0.0.1:4173/) and register a citizen. This temporary database resets when you stop the server. The first run may download MongoDB.

[Development setup](docs/technical-guide.md#development) · [Scoring and appeals](docs/technical-guide.md#priority-appeals-and-area-alerts) · [API reference](docs/technical-guide.md#rest-api) · [Tests](docs/technical-guide.md#checks-and-screenshots) · [Deployment](docs/technical-guide.md#deployment) · [Privacy](docs/privacy.md)
