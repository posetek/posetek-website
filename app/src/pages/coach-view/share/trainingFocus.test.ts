import { describe, expect, it } from "vitest";
import type { Metric } from "../CoachStandings";
import type { SharedAthlete } from "./reportData";
import { trainingFocusOptions } from "./trainingFocus";

function athlete(metrics: Metric[], position?: string): SharedAthlete {
  return { name: "Sample athlete", workouts: 0, testingAttempts: metrics.length, followUp: false, position,
    report: { date: "2026-11-24", comparisonLabel: "Team average", notes: [], metrics } };
}

describe("coaching focus choices", () => {
  it("uses published ranks to compare timed and distance tests and tailors the cue to a known winger", () => {
    const options = trainingFocusOptions(athlete([
      { label: "Right-course dribble", result: "7.3 s", percentile: 25, band: "middle", count: 12 },
      { label: "Vertical jump", result: "12 in", percentile: 10, band: "practice", count: 12 },
      { label: "Recorded sprint", result: "2.1 s", percentile: 90, band: "strong", count: 12 },
    ], "W"));
    expect(options[0]).toMatchObject({ direction: "Build on a strength", category: "Speed", score: { test: "Sprint", result: "2.1 s", rank: 90 } });
    expect(options[0].detail).toContain("wing");
    expect(options[1]).toMatchObject({ direction: "Practice priority", category: "Strength", score: { test: "Vertical jump", result: "12 in", rank: 10 } });
  });

  it("keeps measured results useful without creating a comparison or guessing a position", () => {
    const options = trainingFocusOptions(athlete([
      { label: "Sprint", result: "2.3 s", percentile: null, count: 12 },
      { label: "Vertical jump", result: "13 in", percentile: 90, count: 2, band: "strong" },
      { label: "Left dribble", result: "Unavailable", percentile: 15, count: 12, band: "practice" },
    ]));
    expect(options.map(o => o.score)).toEqual([
      { test: "Sprint", result: "2.3 s", rank: null, estimated: false },
      { test: "Vertical jump", result: "13 in", rank: null, estimated: false },
    ]);
    expect(options.map(o => o.direction)).toEqual(["Build a skill", "Develop this skill"]);
    expect(options[0].detail).not.toContain("wing");
  });

  it("keeps one lower result as the development option and offers a separate observation", () => {
    const [build, develop] = trainingFocusOptions(athlete([{ label: "Left dribble", result: "8 s", percentile: 0, count: 6, band: "practice" }]));
    expect(build.score).toBeNull();
    expect(build.direction).toBe("Practice suggestion");
    expect(develop.score).toEqual({ test: "Left dribble", result: "8 s", rank: 0, estimated: false });
    expect(develop.direction).toBe("Practice priority");
    expect(build.focus).not.toBe(develop.focus);
  });

  it("keeps both options neutral for tied middle ranks and carries any supplied scale qualification", () => {
    const options = trainingFocusOptions(athlete([
      { label: "Broad jump", result: "6 ft", estimated: true, percentile: 50, band: "middle", count: 8 },
      { label: "Sprint", result: "2.6 s", percentile: 50, band: "middle", count: 8 },
    ]));
    expect(options[0].score).toEqual({ test: "Broad jump", result: "6 ft", rank: 50, estimated: true });
    expect(options[1].direction).toBe("Develop this skill");
  });

  it("keeps a middle-ranked skill neutral beside a higher team percentile", () => {
    const [build, develop] = trainingFocusOptions(athlete([
      { label: "Sprint", result: "2.62 s", percentile: 75, count: 12 },
      { label: "Vertical jump", result: "14.5 in", percentile: 60, count: 12, estimated: true },
    ]));
    expect(build.direction).toBe("Build on a strength");
    expect(develop).toMatchObject({ direction: "Develop this skill", score: { rank: 60, estimated: true } });
  });

  it("supplies two distinct editable practice cues for a player who has no results", () => {
    const options = trainingFocusOptions(athlete([]));
    expect(options).toHaveLength(2);
    expect(options.every(option => option.score === null && option.direction === "Practice suggestion" && option.detail.length > 0)).toBe(true);
    expect(options[0].focus).not.toBe(options[1].focus);
  });
});
