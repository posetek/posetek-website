import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { passFrame } from "../../athlete-portal/player/stats/pass-scene";
import PassReplay from "../../athlete-portal/player/stats/PassReplay";
import StationTechnique from "./StationTechnique";
import { technique } from "../testing-stations";
import { fps, loadReplay, stationEndHold, type TechniqueTest } from "./station-replay";
import samples from "./station-tracks.json";

afterEach(() => vi.unstubAllGlobals());

// Reviewed player/reference pairs from the three published Technique Lab selections.
const evidence = {
  shooting: {
    frames: 66, hash: "08480728259973e7524ce9c02e3a0af69aae4b13dcbf0595d150efa014316c88",
    results: [["17.52 m/s", "20.41 m/s"], ["66.8°", "48.3°"], ["51.6°", "55.0°"]],
  },
  passing: {
    frames: 80, hash: "32fcea81eac331bbae8561bed1d62fa287c1ef11acdc27a176b83cf591f8b5ea",
    results: [["17.25 m/s", "15.74 m/s"], ["0.93 s", "0.72 s"], ["2", "2"]],
  },
  dribbling: {
    frames: 254, hash: "0c4025b442875cdc669fe81fa53ede03605783a03c78ca90dc8ef2f15050dc3a",
    results: [["2.3 m/s", "2.7 m/s"], ["7", "6"], ["4.08 s", "3.26 s"]],
  },
} as const;

describe.each(Object.keys(evidence) as TechniqueTest[])("%s station replay", test => {
  const replay = loadReplay(test);
  it("pairs the complete player and comparison tracks with their published results", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(samples[test]));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    expect(Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")).toBe(evidence[test].hash);
    expect(technique.find(t => t.clip === test)?.metrics.map(([,a,b]) => [a,b])).toEqual(
      expect.arrayContaining(evidence[test].results.map(pair => [...pair])),
    );
    expect(fps).toBe(60);
    expect(replay.track.times).toHaveLength(evidence[test].frames);
    expect(replay.reference?.track.times).toBe(replay.track.times);
    expect(replay.reference?.mirrored).toBe(test !== "passing");
    for (const track of [replay.track, replay.reference!.track]) {
      expect(track.times.every((t, i) => {
        const { joints, position } = passFrame(track, i);
        return t === i / fps && joints?.length === 17 && position &&
          [...joints, position].every(p => p.every(Number.isFinite) && p[2] >= 0);
      })).toBe(true);
    }
  });

  it("keeps the full pose and hides unobserved ball positions in Observed only", () => {
    for (const track of [replay.track, replay.reference!.track]) {
      expect(track.ball.some(sample => sample.observed)).toBe(true);
      expect(track.ball.some(sample => !sample.observed)).toBe(true);
      expect(track.ball.every(({ observed }, i) => {
        const filtered = passFrame(track, i, true);
        return filtered.joints?.length === 17 && !!filtered.position === observed;
      })).toBe(true);
    }
  });

  it("plays one complete rep and holds the last pose long enough to read the result", () => {
    const duration = replay.track.times.at(-1)! - replay.track.times[0];
    for (const rate of [.25, .5, 1]) {
      const hold = stationEndHold(duration, rate);
      expect(hold).toBeGreaterThanOrEqual(.5);
      expect(duration / rate + hold).toBeCloseTo(Math.max(4, duration / rate + .5));
    }
  });

  it("renders the actual portal controls with no recording or account dependencies", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("document", { hidden: false });
    const html = renderToStaticMarkup(createElement(StationTechnique, { test, onAdvance: vi.fn() }));
    expect(html).toContain("3D " + test + " replay");
    expect(html).toContain("Play pose playback");
    expect(html).toContain("Show D1 ghost");
    expect(html).not.toContain("Observed only");
    expect(html).toContain("estimated");
    const portal = renderToStaticMarkup(createElement(PassReplay, {
      rep: replay, track: replay.track, metrics: (_reference, _gap, filter) => filter,
    }));
    expect(portal).toContain("Observed only");
    expect(html).toContain("Free view");
    expect(html).toContain("Replay position");
    expect(html).toContain("Playback speed");
    expect(html).not.toMatch(/<video|Replay view|https?:\/\//);
  });
});

it("retains calibrated shot and pass targets and the synchronized strike", () => {
  const { track, reference } = loadReplay("shooting");
  expect(track.goal).toHaveLength(4);
  expect(track.gate).toEqual([1.109, 7.754, .111]);
  const player = passFrame(track, track.audit).position!;
  const ghost = passFrame(reference!.track, track.audit).position!;
  expect(Math.hypot(...player.map((n,i) => n - ghost[i]))).toBeLessThan(.01);
  expect(track.ball.at(-1)?.point).toEqual([1.114, 7.754, .11]);
  expect(loadReplay("passing").track.gate).toEqual([.949, 4, .308]);
});

it("marks the dribble crossing sequence and the short interpolated gap correctly", () => {
  const { track, lap } = loadReplay("dribbling");
  expect(lap!.finish - lap!.start).toBeCloseTo(4.08);
  const middle = track.times.indexOf(lap!.middle), outer = track.times.indexOf(lap!.outer);
  expect(track.ball[middle - 1].point[1]).toBeLessThan(4);
  expect(track.ball[middle].point[1]).toBeGreaterThanOrEqual(4);
  expect(track.ball[outer - 1].point[1]).toBeGreaterThan(4);
  expect(track.ball[outer].point[1]).toBeLessThanOrEqual(4);
  for (let index = 97; index <= 111; index++) {
    expect(passFrame(track, index).estimated).toBe(true);
    expect(passFrame(track, index, true).position).toBeNull();
  }
});
