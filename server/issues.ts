import { Schema, model } from "mongoose";
import { randomUUID } from "node:crypto";
import {
  categories,
  levels,
  states,
  impacts,
  areas,
} from "../shared/domain.js";
import { z } from "zod";
const reference = (ref: string) => ({ type: Schema.Types.ObjectId, ref });
const schema = new Schema(
  {
    tracking: {
      type: String,
      unique: true,
      default: () => "CT-" + randomUUID().slice(0, 8).toUpperCase(),
      required: true,
    },
    owner: { ...reference("User"), required: true },
    anonymous: Boolean,
    category: { type: String, enum: categories, required: true },
    severity: { type: String, enum: levels, required: true },
    safety: {
      type: String,
      enum: impacts,
      default: impacts[0],
      required: true,
    },
    area: { type: String, enum: areas, default: areas[0], required: true },
    priorityOverride: { type: String, enum: levels },
    appeals: [
      {
        reason: { type: String, required: true },
        requestedAt: { type: Date, default: Date.now },
        from: String,
        decision: {
          type: String,
          enum: ["Pending", "Approved", "Denied"],
          default: "Pending",
        },
        reviewer: reference("User"),
        reviewedAt: Date,
        response: String,
        priorDue: Date,
        nextDue: Date,
        priorResolution: Date,
      },
    ],
    description: { type: String, required: true },
    ward: { type: String, required: true },
    location: {
      type: { type: String, default: "Point" },
      coordinates: { type: [Number], required: true },
    },
    photos: [String],
    status: { type: String, enum: states, default: "Reported", required: true },
    department: reference("Department"),
    officer: reference("User"),
    mergedInto: String,
    timeline: [
      {
        status: String,
        assignedTo: String,
        ward: String,
        officer: reference("User"),
        assignedBy: reference("User"),
        remarks: String,
        photos: [String],
        at: { type: Date, default: Date.now },
      },
    ],
    notes: [
      {
        author: reference("User"),
        text: String,
        at: { type: Date, default: Date.now },
      },
    ],
    due: { type: Date, required: true },
    resolvedAt: Date,
    missedDeadline: { type: Boolean, default: false },
    escalations: [Date],
    escalated: { type: Boolean, default: false },
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.index({ location: "2dsphere", category: 1, status: 1 });
schema.index({ owner: 1, createdAt: -1 });
schema.index({ department: 1, status: 1 });
schema.index({ due: 1, escalated: 1 });
schema.index({ ward: 1, createdAt: -1 });
export const Issue = model("Complaint", schema);
export const position = z.object({
  category: z.enum(categories),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const report = position
  .extend({
    severity: z.enum(levels),
    safety: z.enum(impacts).default(impacts[0]),
    area: z.enum(areas).default(areas[0]),
    ward: z
      .string()
      .trim()
      .regex(/^[0-9]{1,4}$/),
    description: z.string().trim().min(10).max(2000),
    anonymous: z.boolean(),
    photos: z.array(z.string().uuid()).max(3),
  })
  .strict();
export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const filters = pagination
  .extend({
    category: z.enum(categories).optional(),
    ward: report.shape.ward.optional(),
    status: z.enum(states).optional(),
    tracking: z
      .string()
      .toUpperCase()
      .regex(/^CT-[A-F0-9]{8}$/)
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(["oldest", "newest"]).default("newest"),
  })
  .strict();
export function criteria(input: unknown) {
  const { page, sort, from, to, ...rest } = filters
    .refine(
      (v) => !v.from || !v.to || v.from <= v.to,
      "End date must be on or after start date",
    )
    .parse(input);
  return {
    page,
    order: sort === "newest" ? (-1 as const) : (1 as const),
    query: {
      ...rest,
      ...(from || to
        ? {
            createdAt: {
              ...(from && { $gte: new Date(from) }),
              ...(to && { $lt: new Date(Date.parse(to) + 86400000) }),
            },
          }
        : {}),
    },
  };
}
