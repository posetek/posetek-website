import { describe, expect, it } from "vitest";
import { technique } from "../testing-stations";
import { fps, initialView, loadReplay, replayCamera, views, type TechniqueTest } from "./station-replay";
import samples from "./station-tracks.json";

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
    expect(replay.length).toBe(evidence[test].frames);
    expect(replay.every(({ player, pro }) => [player,pro].every(track =>
      track.body.length === 17 && [...track.body, track.ball].every(p => p.every(Number.isFinite) && p[2] >= 0)))).toBe(true);
    expect(replay.some(frame => frame.pro.estimated)).toBe(false);
    expect(replay.flatMap((frame, index) => frame.player.estimated ? [index] : []))
      .toEqual(test === "dribbling" ? Array.from({ length: 15 }, (_, i) => i + 97) : []);
  });

  it("keeps both bodies and ball paths in frame throughout rotation on phone and desktop", () => {
    const points = replay.flatMap(({ player, pro }) => [...player.body, player.ball, ...pro.body, pro.ball]);
    for (const [width, height] of [[312,180],[358,300],[700,315]]) {
      for (const orbit of [initialView(test, width, height), { yaw: -90, tilt: 6 }, { yaw: 180, tilt: 35 }, { yaw: 32, tilt: 79 }]) {
        const project = replayCamera(test, replay, orbit, width, height);
        expect(points.every(point => {
          const { x, y, scale } = project(point);
          return scale > 0 && x >= 12 && y >= 9 && x <= width - 12 && y <= height - 9;
        })).toBe(true);
      }
    }
  });
});

it("aligns shot impact and preserves the measured goal and pass end positions", () => {
  const shot = loadReplay("shooting");
  const { player, pro } = shot[views.shooting.preview];
  expect(Math.hypot(...player.ball.map((n,i) => n - pro.ball[i]))).toBeLessThan(.01);
  expect(shot.at(-1)?.player.ball).toEqual([1.114, 7.754, .11]);
  expect(loadReplay("passing").at(-1)?.player.ball).toEqual([.944, 3.958, .304]);
});

it("keeps the shooting player legible on a portrait phone while retaining the entire goal", () => {
  const replay = loadReplay("shooting");
  const camera = replayCamera("shooting", replay, initialView("shooting", 358, 300), 358, 300);
  const ys = replay[views.shooting.preview].player.body.map(p => camera(p).y);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(90);
  for (const x of [-3.477,3.342]) {
    const corner = camera([x,7.754,2.117]);
    expect(corner.x > 0 && corner.x < 358 && corner.y > 0 && corner.y < 300).toBe(true);
  }
});
