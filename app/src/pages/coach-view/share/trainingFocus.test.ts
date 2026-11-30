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
    expect(options[0]).toMatchObject({ direction: "Build on a strength", category: "Speed", evidence: "Sprint · 2.1 s · 90th team percentile" });
    expect(options[0].detail).toContain("wing");
    expect(options[1]).toMatchObject({ direction: "Develop a lower result", category: "Strength", evidence: "Vertical jump · 12 in · 10th team percentile" });
  });

  it("keeps measured results useful without creating a comparison or guessing a position", () => {
    const options = trainingFocusOptions(athlete([
      { label: "Sprint", result: "2.3 s", percentile: null, count: 12 },
      { label: "Vertical jump", result: "13 in", percentile: 90, count: 2, band: "strong" },
      { label: "Left dribble", result: "Unavailable", percentile: 15, count: 12, band: "practice" },
    ]));
    expect(options.map(o => o.evidence)).toEqual(["Sprint · 2.3 s · Unranked", "Vertical jump · 13 in · Unranked"]);
    expect(options.map(o => o.direction)).toEqual(["Build on a skill", "Choose a development focus"]);
    expect(options[0].detail).not.toContain("wing");
  });

  it("keeps one lower result as the development option and offers a separate observation", () => {
    const [build, develop] = trainingFocusOptions(athlete([{ label: "Left dribble", result: "8 s", percentile: 0, count: 6, band: "practice" }]));
    expect(build.evidence).toBe("Coach observation");
    expect(develop.evidence).toBe("Left dribble · 8 s · 0th team percentile");
    expect(develop.direction).toBe("Develop a lower result");
    expect(build.focus).not.toBe(develop.focus);
  });

  it("keeps both options neutral for tied middle ranks and carries any supplied scale qualification", () => {
    const options = trainingFocusOptions(athlete([
      { label: "Broad jump", result: "6 ft", estimated: true, percentile: 50, band: "middle", count: 8 },
      { label: "Sprint", result: "2.6 s", percentile: 50, band: "middle", count: 8 },
    ]));
    expect(options[0].evidence).toContain("Estimated scale");
    expect(options[1].direction).toBe("Choose a development focus");
  });

  it("supplies two distinct editable practice cues for a player who has no results", () => {
    const options = trainingFocusOptions(athlete([]));
    expect(options).toHaveLength(2);
    expect(options.every(option => option.evidence === "Coach observation" && option.detail.length > 0)).toBe(true);
    expect(options[0].focus).not.toBe(options[1].focus);
  });
});
