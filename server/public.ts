import { store } from "./workspace.js";
import { Router } from "express";
import { Issue, filters, criteria } from "./issues.js";
import { pending, overdue, countIf } from "./metrics.js";
import { guard, requireThat } from "./auth.js";
export const dashboard = Router();

const cell = (i: number) => ({
  $round: [{ $arrayElemAt: ["$location.coordinates", i] }, 2],
});
dashboard.use("/demo", guard(), (_, res, next) => {
  requireThat(res.locals.user.demo, "Demo account required", 403);
  next();
});
dashboard.get(["/", "/demo"], async (req, res) => {
  const validated = filters
    .pick({ from: true, to: true, ward: true, status: true, category: true })
    .parse(req.query);
  const { query } = criteria(validated);
  const [result] = await store(Issue)
    .aggregate([
      { $match: query },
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
    ])
    .option({ maxTimeMS: 10000 });
  res.json(result);
});
