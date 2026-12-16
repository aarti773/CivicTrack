import { inWorkspace, store } from "./workspace.js";
import { Zone } from "./routing.js";
import { Audit, atomic } from "./workflow.js";
import { Notice } from "./operations.js";
import bcrypt from "bcryptjs";
import { Issue } from "./issues.js";
import { User, Department } from "./models.js";
import { states } from "../shared/domain.js";

const examples = [
  [
    "Roads",
    "Reported",
    "Paving stones are loose beside the library crossing.",
    "Waiting for inspection.",
  ],
  [
    "Streetlights",
    "Verified",
    "Three lamps along the park path are dark after sunset.",
    "The lighting team confirmed a cable fault.",
  ],
  [
    "Sanitation",
    "Assigned",
    "The recycling bins near the market are overflowing.",
    "A collection truck has been assigned.",
  ],
  [
    "Water and drainage",
    "In progress",
    "Rainwater collects at the entrance to the bus terminal.",
    "Crews are clearing the drain beneath the footpath.",
  ],
  [
    "Infrastructure",
    "Awaiting confirmation",
    "The handrail on the community centre ramp is loose.",
    "The anchors were replaced. Resident confirmation is pending.",
  ],
  [
    "Roads",
    "Resolved",
    "A pothole spans the cycle lane outside the sports ground.",
    "The patch was inspected and the resident confirmed the repair.",
  ],
  [
    "Sanitation",
    "Resolved",
    "Garden waste was blocking the pavement by the playground.",
    "The waste was collected and the pavement swept.",
  ],
  [
    "Streetlights",
    "Resolved",
    "A streetlight flickered beside the evening bus stop.",
    "The faulty driver was replaced and tested after sunset.",
  ],
  [
    "Water and drainage",
    "Resolved",
    "A leaking valve left a pool of water beside the public tap.",
    "The seal was replaced and the line pressure checked.",
  ],
  [
    "Roads",
    "In progress",
    "The raised crossing near the school has faded markings.",
    "Work resumed after a resident reported an unfinished edge.",
  ],
  [
    "Infrastructure",
    "Resolved",
    "A broken bench near the health centre had a sharp edge.",
    "The seat and damaged fittings were replaced.",
  ],
  [
    "Encroachment",
    "Resolved",
    "Discarded packing crates blocked the accessible ramp.",
    "The ramp was cleared and inspected.",
  ],
] as const;

export function seedExamples(now = new Date()) {
  return inWorkspace(true, async () => {
    const users = store(User),
      issues = store(Issue),
      units = store(Department),
      zones = store(Zone),
      logs = store(Audit),
      notices = store(Notice);
    await Promise.all([
      users.init(),
      issues.init(),
      units.init(),
      zones.init(),
      logs.init(),
      notices.init(),
    ]);
    if (await users.exists({ demo: true }))
      return { created: false, total: await issues.countDocuments() };
    const password = await bcrypt.hash("CivicDemo!2026", 12);
    return atomic(async () => {
      const roads = await units.create({ name: "Road maintenance" });
      const services = await units.create({ name: "Neighbourhood services" });
      const water = await units.create({ name: "Water and drainage" });
      const [owner, officer, admin] = await users.create(
        [
          {
            name: "Mira Sharma",
            role: "Citizen",
            email: "citizen@civictrack.example",
            password,
            demo: true,
          },
          {
            name: "Kabir Singh",
            role: "Officer",
            department: roads._id,
            email: "officer@civictrack.example",
            password,
            demo: true,
          },
          {
            name: "Anika Rao",
            role: "Admin",
            email: "admin@civictrack.example",
            password,
            demo: true,
          },
          {
            name: "Sample resident",
            role: "Citizen",
            email: "resident@civictrack.example",
            password: await bcrypt.hash(crypto.randomUUID(), 10),
          },
        ],
        { ordered: true },
      );
      if (!owner || !officer || !admin) throw Error("Demo staff unavailable");
      await zones.create({
        category: "Roads",
        ward: "12",
        department: roads._id,
        lat: 28.61,
        lng: 77.21,
        meters: 1800,
      });

      const sites = [
        ["12", 77.21, 28.61],
        ["14", 77.24, 28.63],
        ["18", 77.18, 28.59],
      ] as const;
      const ages = [3, 18, 30, 59, 82, 116, 210, 410, 625, 800, 1090, 1500];
      const hours = (n: number) => new Date(now.getTime() + n * 3600000);
      const records = examples.map(
        ([category, status, description, update], i) => {
          const [ward, x, y] = sites[i % sites.length];
          const tracking = "CT-DE00" + String(i + 1).padStart(4, "0");
          const end =
            status === "Resolved" ? hours(12 + i * 3 - ages[i]) : hours(-1);
          const createdAt = hours(-ages[i]);
          const unit =
            category === "Roads"
              ? roads
              : category === "Water and drainage"
                ? water
                : services;
          const assigned = states.indexOf(status) >= 2;
          const steps = states.slice(0, states.indexOf(status) + 1);
          const timeline = steps.map((step, j) => ({
            status: step,
            at: new Date(
              createdAt.getTime() +
                ((end.getTime() - createdAt.getTime()) * j) /
                  Math.max(1, steps.length - 1),
            ),
            ...(step === status ? { remarks: update } : {}),
            ...(step === "Assigned"
              ? {
                  assignedTo: unit.name,
                  ward,
                  assignedBy: admin._id,
                  ...(unit === roads ? { officer: officer._id } : {}),
                }
              : {}),
          }));
          return {
            ...(assigned
              ? {
                  department: unit._id,
                  ...(unit === roads ? { officer: officer._id } : {}),
                }
              : {}),
            ...(i === 4
              ? {
                  appeals: [
                    {
                      reason: "Please check the lower fixing as well.",
                      requestedAt: hours(-0.5),
                      from: status,
                      decision: "Pending",
                    },
                  ],
                }
              : {}),
            tracking,
            owner: owner._id,
            category,
            status,
            ward,
            description,
            anonymous: false,
            timeline,
            severity: i % 3 === 0 ? "High" : i % 3 === 1 ? "Medium" : "Low",
            safety: i % 3 === 0 ? "Possible injury" : "No known risk",
            area: "Street",
            location: {
              type: "Point",
              coordinates: [x + i * 0.0002, y - i * 0.0002],
            },
            createdAt,
            updatedAt: timeline.at(-1)!.at,
            due: hours(72 - ages[i]),
            ...(status === "Resolved" ? { resolvedAt: end } : {}),
          };
        },
      );
      for (const record of records)
        await new issues(record).save({ timestamps: false });
      await logs.create({
        action: "Load demo reports",
        target: "12 sample reports",
      });
      await notices.insertMany([
        {
          recipient: owner._id,
          message:
            "CT-DE000005 · Check the handrail repair in your report history.",
        },
        {
          recipient: officer._id,
          message: "CT-DE000010 · Road marking work is in progress.",
        },
        { recipient: admin._id, message: "CT-DE000005 · Reopening requested." },
      ]);
      return { created: true, total: records.length };
    });
  });
}
