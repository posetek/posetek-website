export const mastery = [
  { field: "toeTaps", screen: "reps", title: "Toe taps" },
  { field: "control", screen: "insideCount", title: "Inside touches" },
  { field: "rolls", screen: "rollsCount", title: "Sole rolls" },
] as const;

// Each file contains one attempt above its own tracking. The results stay with that
// attempt, including when the browser shows only the poster for reduced motion.
export const athletic = [
  { clip: "jump", title: "Vertical jump", result: "49.7 cm" },
  { clip: "broadJump", title: "Broad jump", result: "2.41 m" },
  { clip: "sprint", title: "Sprint", result: "2.63 s" },
  { clip: "turn", title: "Change of direction", result: "5.34 s" },
] as const;

export const technique = [
  {
    clip: "shooting", title: "Shooting",
    metrics: [
      ["Shot speed", "17.52 m/s", "20.41 m/s"],
      ["Knee at strike", "66.8°", "48.3°"],
      ["Hip at strike", "51.6°", "55.0°"],
    ],
  },
  {
    clip: "passing", title: "Passing",
    metrics: [
      ["Pass speed", "17.25 m/s", "15.74 m/s"],
      ["Touch to pass", "0.93 s", "0.72 s"],
      ["Touches", "2", "2"],
    ],
  },
  {
    clip: "dribbling", title: "Dribbling",
    metrics: [
      ["Median speed", "2.3 m/s", "2.7 m/s"],
      ["Touches", "7", "6"],
      ["Course time", "4.08 s", "3.26 s"],
    ],
  },
] as const;
