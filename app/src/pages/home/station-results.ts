import type { technique } from "./testing-stations";

// Kept small for the static page. The recording contract checks every value
// against the lazy-loaded, unmodified Kai sequences, including split order.
export const athleticTests = [
  { key: "sprint", title: "Sprint", results: [["Est. top speed", "12.5 mph"], ["Average speed", "8.7 mph"], ["Acceleration", "5.76 m/s²"], ["Run time", "2.48 s"]] },
  { key: "jump", title: "Vertical jump", results: [["Jump height", "21.8 in"]] },
  { key: "broadJump", title: "Broad jump", results: [["Distance", "6.22 ft"], ["Flight time", "0.37 s"], ["Takeoff", "0.50 s"], ["Landing", "0.87 s"]] },
  { key: "dribbling", title: "Dribbling", results: [["Outbound", "2.91 s"], ["Turn", "2.12 s"], ["Return", "2.45 s"], ["Total time", "7.48 s"]] },
  { key: "changeOfDirection", title: "Change of direction", results: [["Outbound", "1.99 s"], ["Turn", "1.08 s"], ["Return", "1.61 s"], ["Total time", "4.68 s"]] },
  { key: "shooting", title: "Shooting", results: [["Ball speed", "50.6 mph"], ["Shooting foot", "Left"]] },
] as const;

// These counts come from the three corresponding sets in players-media/score.jpg.
// The phone footage shows part of each drill. Counts are full-set examples.
export const masteryResults = [
  { count: 101, unit: "touches" }, { count: 52, unit: "reps" }, { count: 35, unit: "rolls" },
] as const;
export const setSeconds = 30;
export type Metric = readonly [string, string, string?];

// Additional outcomes from the same reviewed takes. The pass score is
// measured against the gate center and has no published pro comparison.
export const outcomes: Record<typeof technique[number]["clip"], Metric> = {
  shooting: ["Result", "Goal", "Goal"],
  passing: ["Gate accuracy", "75.9/100"],
  dribbling: ["Path efficiency", "81.1%", "83.4%"],
};
