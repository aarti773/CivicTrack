import { Router } from "express";
import { Issue, filters } from "./issues.js";
import { active } from "../shared/domain.js";
export const dashboard = Router();
const pending = { $in: ["$status", active] };
const overdue = { $and: [pending, { $lt: ["$due", "$$NOW"] }] };
const countIf = (test: unknown) => ({ $sum: { $cond: [test, 1, 0] } });
const cell = (i: number) => ({
  $round: [{ $arrayElemAt: ["$location.coordinates", i] }, 2],
});
dashboard.get("/", async (req, res) => {
  const { from, to, ...query } = filters
    .pick({ from: true, to: true, ward: true, status: true, category: true })
    .parse(req.query);
  const [result] = await Issue.aggregate([
    {
      $match: {
        ...query,
        ...(from || to
          ? {
              createdAt: {
                ...(from && { $gte: new Date(from) }),
                ...(to && { $lt: new Date(Date.parse(to) + 86400000) }),
              },
            }
          : {}),
      },
    },
    {
      $facet: {
        stats: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              resolved: countIf({ $eq: ["$status", "Resolved"] }),
              pending: countIf(pending),
              overdue: countIf(overdue),
              hours: {
                $avg: {
                  $divide: [
                    { $subtract: ["$resolvedAt", "$createdAt"] },
                    3600000,
                  ],
                },
              },
            },
          },
        ],
        wards: [
          { $match: { ward: /^[0-9]{1,4}$/ } },
          { $group: { _id: "$ward", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 50 },
        ],
        trend: [
          {
            $group: {
              _id: { $dateToString: { date: "$createdAt", format: "%Y-%m" } },
              pending: countIf(pending),
              overdue: countIf(overdue),
            },
          },
          { $sort: { _id: -1 } },
          { $limit: 12 },
          { $sort: { _id: 1 } },
        ],
        cells: [
          { $group: { _id: [cell(1), cell(0)], count: { $sum: 1 } } },
          { $match: { count: { $gte: 3 } } },
          { $sort: { count: -1 } },
          { $limit: 500 },
        ],
      },
    },
  ]).option({ maxTimeMS: 10000 });
  res.json(result);
});
