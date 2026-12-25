import type { Lap, PassSampleData, PassTrack, Point } from "../../athlete-portal/player/stats/pass-scene";
import samples from "./station-tracks.json";

export type TechniqueTest = keyof typeof samples;
type Camera = "player" | "reference";
type FrameSpan = readonly [number, number];
export const fps = 60;

// Keep the result visible through one complete replay and a short final hold.
export function stationEndHold(duration: number, rate: number) {
  return Math.max(.5, 4 - duration / rate);
}

// Inclusive frame spans with paired ball observations in the source edit.
// The portal can hide fitted positions without changing the recorded scores.
// The comparison is already mirrored and synchronized to the player.
const observed: Record<TechniqueTest, Record<Camera, FrameSpan[]>> = {
  shooting: {
    player: [[0,22], [33,65]],
    reference: [[0,13], [16,21], [30,30], [33,56]],
  },
  passing: {
    player: [[0,8], [11,11], [20,20], [22,23], [26,35], [47,47], [51,51], [55,55], [59,59], [63,63], [76,79]],
    reference: [[0,7], [11,12], [18,34], [37,53], [59,69]],
  },
  dribbling: {
    player: [[0,2], [4,6], [8,10], [12,14], [16,18], [20,21], [33,33], [54,54], [56,57], [89,89], [224,237], [240,241], [250,253]],
    reference: [[0,1], [9,9], [12,45], [50,65], [69,75], [86,90], [96,107], [110,126], [129,149], [154,180], [183,203]],
  },
};

const focus = { shooting: 27, passing: 69, dribbling: 142 };
const goal: Point[] = [[-3.477, 7.754, 0], [3.342, 7.754, 0], [3.342, 7.754, 2.117], [-3.477, 7.754, 2.117]];
const targets: Record<TechniqueTest, Point | null> = {
  shooting: [1.109, 7.754, .111],
  passing: [.949, 4, .308],
  dribbling: null,
};

// The dribble starts after the feed. Highlight the middle and return gates
// on the first frame crossing y = 4 m in each direction.
const lap: Lap = { start: .125, middle: 140 / fps, outer: 186 / fps, finish: 4.205 };

export function loadReplay(test: TechniqueTest): PassSampleData & { track: PassTrack } {
  const rows = samples[test];
  const times = rows.map((_, i) => i / fps);

  function decode(subject: Camera): PassTrack {
    const track: PassTrack = {
      times, audit: focus[test], trial: true, pose: [], ball: [],
      gate: subject === "player" ? targets[test] : null,
    };
    if (test === "shooting") {
      track.shooting = true;
      if (subject === "player") track.goal = goal;
    }
    rows.forEach((frame, index) => {
      const row = frame[subject === "player" ? 0 : 1] as number[];
      const t = times[index];
      // Public rows store 17 body landmarks and a ball center in millimetres.
      const point = (i: number): Point => [row[i] / 1000, row[i + 1] / 1000, row[i + 2] / 1000];
      track.pose.push({ t, segment: 0, planted: [], joints: Array.from({ length: 17 }, (_, i) => point(i * 3)) });
      const paired = observed[test][subject].some(([a,b]) => index >= a && index <= b);
      const interpolated = subject === "player" && frame[2] === 1;
      track.ball.push({ t, segment: 0, point: point(51), observed: paired && !interpolated, gap: false });
    });
    return track;
  }

  const track = decode("player");
  const side = test === "dribbling" ? "Left" : "Right";
  const mirrored = test !== "passing";
  return {
    title: test, side, time: "", track, metrics: {},
    lap: test === "dribbling" ? lap : undefined,
    reference: { track: decode("reference"), side: test === "shooting" ? "Left" : "Right", mirrored, mean: null, metrics: {} },
  };
}
