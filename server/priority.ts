import { levels, active } from "../shared/domain.js";
import type { Issue } from "./issues.js";
export function priority(issue: InstanceType<typeof Issue>, now = Date.now()) {
  const end = active.includes(issue.status)
    ? now
    : ((issue.resolvedAt ?? issue.timeline.at(-1)?.at)?.getTime() ?? now);
  const days = Math.max(
    0,
    Math.floor((end - issue.createdAt.getTime()) / 86400000),
  );
  const factors = [
    {
      label: "Severity · " + issue.severity,
      points: { Low: 5, Medium: 15, High: 30, Critical: 40 }[issue.severity],
    },
    {
      label: "Public safety · " + issue.safety,
      points: {
        Unspecified: 0,
        "No known risk": 0,
        "Possible injury": 15,
        "Immediate danger": 30,
      }[issue.safety],
    },
    {
      label: "Affected area · " + issue.area,
      points: {
        Unspecified: 0,
        "Single site": 2,
        Street: 6,
        Neighbourhood: 10,
        "Multiple wards": 15,
      }[issue.area],
    },
    { label: "Age · " + days + " full days", points: Math.min(days * 3, 15) },
  ];
  const score = factors.reduce((n, f) => n + f.points, 0);
  const suggested =
    levels[score >= 75 ? 3 : score >= 50 ? 2 : score >= 25 ? 1 : 0];
  return {
    score,
    factors,
    suggested,
    level: issue.priorityOverride ?? suggested,
  };
}
