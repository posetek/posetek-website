import { describe, expect, it } from "vitest";
import recordings from "./recorded-movement.json";
import { stationCamera, stationGuides } from "./station";

describe("athletic station", () => {
  it("keeps actual tags separate from visual guides for uncalibrated captures", () => {
    expect(recordings.sequences.map(rep => stationGuides(rep).source)).toEqual([
      "capture", "jump-ground", "takeoff-landing", "capture", "foot-contact", "capture",
    ]);
    const turn = recordings.sequences.find(rep => rep.key === "changeOfDirection")!;
    const { markers } = stationGuides(turn);
    expect(markers).toEqual([[0.12982, 0.52007], [0.97063, 0.55484]]);
    expect(turn.calibration).toBeUndefined();
  });

  for (const rep of recordings.sequences) {
    it(`fits every ${rep.key} pose, ball and course guide on phones and desktop`, () => {
      const aspect = rep.sourceAspectRatio ?? recordings.sourceAspectRatio;
      const camera = stationCamera(rep, aspect);
      for (const [width, height] of [[250, 140], [340, 240], [700, 370], [940, 550]]) {
        let clearance = Infinity;
        let maxGroundError = 0;
        let maxDistortion = 0;
        rep.frames.forEach((points, index) => {
          const { project, scale, courseX, markers, track, groundAt } = camera({ width, height }, index);
          const check = (point: number[], radius = 0) => {
            const [x, y] = project(point);
            clearance = Math.min(clearance, x - radius, width - x - radius, y - radius, height - y - radius);
          };
          points.forEach(point => check(point));
          const ball = rep.ball?.[index];
          if (ball) check([ball.x, ball.y], ball.radius * scale);
          for (const marker of markers) {
            const [x, y] = project(marker);
            maxGroundError = Math.max(maxGroundError, Math.abs(groundAt(x) - y));
            if (track) {
              const slot = courseX(marker[0]);
              clearance = Math.min(clearance, slot, width - slot);
            } else check(marker);
          }
          const [x, y] = project([0, 0]);
          const [dx, dy] = project([1 / aspect, 1]);
          maxDistortion = Math.max(maxDistortion, Math.abs(dx - x - (dy - y)));
        });
        expect(clearance).toBeGreaterThan(10);
        expect(maxGroundError).toBeLessThan(0.001);
        expect(maxDistortion).toBeLessThan(1e-9);
      }
    });
  }
});
