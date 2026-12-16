export const categories = [
  "Roads",
  "Sanitation",
  "Water and drainage",
  "Streetlights",
  "Infrastructure",
  "Encroachment",
  "Other",
] as const;
export const impacts = [
  "Unspecified",
  "No known risk",
  "Possible injury",
  "Immediate danger",
] as const;
export const areas = [
  "Unspecified",
  "Single site",
  "Street",
  "Neighbourhood",
  "Multiple wards",
] as const;
export const levels = ["Low", "Medium", "High", "Critical"] as const;
export const states = [
  "Reported",
  "Verified",
  "Assigned",
  "In progress",
  "Awaiting confirmation",
  "Resolved",
  "Merged",
] as const;
export const active = states.slice(0, 5);
export const radius = 150;
export type Status = (typeof states)[number];
