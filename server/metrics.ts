import { store } from "./workspace.js";
import { Department } from "./models.js";
import { Types } from "mongoose";
import { active } from "../shared/domain.js";
import { Issue, filters, criteria } from "./issues.js";
import { z } from "zod";
export const pending = { $in: ["$status", active] };
export const overdue = { $and: [pending, { $lt: ["$due", "$$NOW"] }] };
export const countIf = (test: unknown) => ({ $sum: { $cond: [test, 1, 0] } });
const resolved = { $eq: ["$status", "Resolved"] };
const filter = filters
  .pick({ from: true, to: true, ward: true })
  .extend({
    department: z
      .string()
      .regex(/^[a-f\d]{24}$/)
      .optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, "Invalid date range");
export async function performance(input: unknown) {
  const { department, ...dates } = filter.parse(input);
  const { query } = criteria(dates);
  return store(Issue)
    .aggregate([
      {
        $match: {
          ...query,
          department: department
            ? new Types.ObjectId(department)
            : { $type: "objectId" },
          status: { $ne: "Merged" },
        },
      },
      {
        $group: {
          _id: "$department",
          pending: countIf(pending),
          overdue: countIf(overdue),
          resolved: countIf(resolved),
          onTime: countIf({
            $and: [
              resolved,
              { $lte: ["$resolvedAt", "$due"] },
              { $ne: [{ $ifNull: ["$missedDeadline", false] }, true] },
              { $eq: [{ $size: { $ifNull: ["$escalations", []] } }, 0] },
            ],
          }),
          hours: {
            $avg: {
              $cond: [
                resolved,
                {
                  $divide: [
                    { $subtract: ["$resolvedAt", "$createdAt"] },
                    3600000,
                  ],
                },
                null,
              ],
            },
          },
          reopened: countIf({
            $or: [
              { $in: ["Approved", { $ifNull: ["$appeals.decision", []] }] },
              // Older reports recorded reopening as a second return to work after proof.
              {
                $let: {
                  vars: {
                    proof: {
                      $indexOfArray: [
                        "$timeline.status",
                        "Awaiting confirmation",
                      ],
                    },
                  },
                  in: {
                    $and: [
                      { $gte: ["$$proof", 0] },
                      {
                        $gt: [
                          {
                            $indexOfArray: [
                              "$timeline.status",
                              "In progress",
                              { $add: ["$$proof", 1] },
                            ],
                          },
                          "$$proof",
                        ],
                      },
                    ],
                  },
                },
              },
            ],
          }),
        },
      },
      {
        $lookup: {
          from: store(Department).collection.name,
          localField: "_id",
          foreignField: "_id",
          as: "unit",
        },
      },
      {
        $project: {
          pending: 1,
          overdue: 1,
          resolved: 1,
          reopened: 1,
          onTime: 1,
          hours: { $round: ["$hours", 2] },
          name: { $first: "$unit.name" },
          compliance: {
            $cond: [
              { $gt: ["$resolved", 0] },
              {
                $round: [
                  { $multiply: [100, { $divide: ["$onTime", "$resolved"] }] },
                  1,
                ],
              },
              null,
            ],
          },
        },
      },
      { $sort: { pending: -1, name: 1 } },
    ])
    .option({ maxTimeMS: 10000 });
}
