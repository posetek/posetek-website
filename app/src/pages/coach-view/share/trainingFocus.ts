import { ordinal, testName } from "../CoachStandings";
import { hasScore, type SharedAthlete } from "./reportData";
import type { Category } from "./coachNotes";

type Cue = { focus: string; category: Category; detail: string };
export type TrainingOption = Cue & { direction: string; evidence: string };

const cues: Record<string, Cue> = {
  "Left dribble": { focus: "Left-foot control", category: "Technique", detail: "Carry through a turn with the left foot, then accelerate with the ball close." },
  "Right dribble": { focus: "Right-foot control", category: "Technique", detail: "Receive on the right foot and keep the next touch within a stride as you turn." },
  Sprint: { focus: "First-step speed", category: "Speed", detail: "Push through the first three strides when accelerating to a loose ball." },
  "Change of direction": { focus: "Speed out of a turn", category: "Speed", detail: "Shorten the steps before a turn and accelerate toward the next marker." },
  "Vertical jump": { focus: "Vertical takeoff", category: "Strength", detail: "Time the arm swing with the push off the ground, then land under control." },
  "Broad jump": { focus: "Forward power", category: "Strength", detail: "Drive forward from two feet and hold a balanced landing." },
  "Ball striking": { focus: "Clean ball contact", category: "Technique", detail: "Plant the support foot beside the ball and strike through the middle toward a target." },
};
const firstTouch: Cue = { focus: "Directional first touch", category: "Technique", detail: "Scan before receiving and take the first touch toward open space." };

export function trainingFocusOptions(athlete: SharedAthlete): TrainingOption[] {
  const scored = (athlete.report?.metrics ?? []).filter(hasScore).flatMap(metric => {
    const name = testName(metric.label);
    if (!Object.hasOwn(cues, name)) return [];
    // The published percentile already accounts for faster times and longer or higher jumps.
    // Missing ranks and suppressed comparisons cannot establish a strength or a weakness.
    const p = metric.percentile;
    const rank = typeof p === "number" && Number.isFinite(p) && p >= 0 && p <= 100 &&
      (metric.count == null || Number.isInteger(metric.count) && metric.count >= 5) ? p : null;
    return [{ name, metric, rank, cue: cues[name] }];
  });
  const ranked = scored.filter(row => row.rank !== null).sort((a, b) => b.rank! - a.rank!);
  const ascending = [...ranked].reverse();
  const strongest = ranked.find(row => row.metric.band === "strong" || (!row.metric.band && row.rank! >= 75));
  const weakest = ascending.find(row => row.metric.band === "practice" || (!row.metric.band && row.rank! < 25));
  const first = strongest ?? ranked.find(row => row !== weakest) ?? scored.find(row => row !== weakest);
  const others = scored.filter(row => row !== first);
  const second = weakest ?? ascending.find(row => row !== first) ??
    others.find(row => row.cue.category !== first?.cue.category) ?? others[0];
  function option(row: (typeof scored)[number] | undefined, fallback: Cue, direction: string): TrainingOption {
    const cue = row?.cue ?? fallback;
    const detail = athlete.position === "W" && cue === cues.Sprint ? "Accelerate down the wing after a forward first touch." : cue.detail;
    const evidence = row ? [row.name, row.metric.result, ...(row.metric.estimated ? ["Estimated scale"] : []),
      row.rank == null ? "Unranked" : ordinal(row.rank) + " team percentile"].join(" · ") : "Coach observation";
    return { ...cue, detail, direction, evidence };
  }
  const alternate = first?.cue.category === "Technique" || !first ? cues.Sprint : firstTouch;
  return [
    option(first, firstTouch, strongest ? "Build on a strength" : scored.length ? "Build on a skill" : "Choose a starting focus"),
    option(second, alternate, weakest || (first?.rank != null && second?.rank != null && second.rank < first.rank) ? "Develop a lower result" : "Choose a development focus"),
  ];
}
