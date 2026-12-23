import { describe, expect, it } from "vitest";
import { athleteFraming, athleteRect, contentRect, frameAtTime, pictureSize, poseFrames, poseTimeline } from "./pose-playback";
import { parseTracking } from "./replay-tracking";
import demo from "../pages/home/landing-pose-demo-data.json";

describe("pose coordinate contract", () => {
  it("uses COCO confidence while retaining MediaPipe depth and legacy coordinates", () => {
    expect(poseFrames([Array.from({ length: 17 }, () => [.2, .3, .01])])[0].every(point => point.x === null)).toBe(true);
    expect(poseFrames([[[.2, .3, .01]]], { keypointLayout: "coco17" })[0][0].x).toBeNull();
    expect(poseFrames([[[.2, .3, -.5]]], { keypointLayout: "mediapipe33" })[0][0].x).toBe(.2);
    expect(poseFrames([[[.2, .3]]])[0][0].x).toBe(.2);
    for (const visibility of [null, false, "", NaN, Infinity, 1.1]) {
      expect(poseFrames([[[.2, .3, 0, visibility], { x: .2, y: .3, visibility }]])[0].every(point => point.x === null)).toBe(true);
    }
  });
  it("invalid and invisible points cannot create upper-left lines", () => {
    const points = poseFrames([[[null, null], ["", .2], [false, .2], [.2, .3, 0, .01], [-.1, .5], [1.1, .5], [0, 0, 0, 1]]])[0];
    for (const point of points.slice(0, -1)) expect(point.x).toBeNull();
    expect(points.at(-1)).toMatchObject({ x: 0, y: 0 });
  });
  it("normalizes declared pixel coordinates and preserves empty frames", () => {
    expect(poseFrames({ frames: [{ landmarks: [{ x: 320, y: 180, confidence: .9 }] }, null] },
      { coordinateSpace: "pixels", videoWidth: 640, videoHeight: 360 })).toEqual([[{ x: .5, y: .5, visibility: .9 }], []]);
    expect(poseFrames([[[320, 180]]])[0][0].x).toBeNull();
    expect(poseFrames([[[320, 180]]], { coordinateSpace: "pixels" })[0][0].x).toBeNull();
  });
  it('reads the size saved with the rep, else off an ArUco marker, else the recording header', () => {
    expect(pictureSize({ videoDisplayWidth: 1280, videoDisplayHeight: 720 })).toEqual({ width: 1280, height: 720 });
    // The vertical jump station: an upright 720 × 1280 picture, known only from its marker.
    const marker = { centerPixel: { x: 416.937950134277, y: 774.086807250977 }, centerNormalized: { x: .579080486297607, y: .604755318164825 } };
    expect(pictureSize({ arucoMarkers: [marker] })).toEqual({ width: 720, height: 1280 });
    expect(pictureSize({}, { width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
    expect(pictureSize({})).toBeNull();
  });

  it("letterboxes the same content rectangle as object-fit contain", () => {
    expect(contentRect(400, 300, 1920, 1080)).toEqual({ x: 0, y: 37.5, width: 400, height: 225 });
    expect(contentRect(400, 300, 1080, 1920)).toEqual({ x: 115.625, y: 0, width: 168.75, height: 300 });
  });
});
describe("individual attempt framing", () => {
  for (const sequence of demo.sequences) {
    it(`fits every ${sequence.key} pose without stretching or zooming mid-rep`, () => {
      const frames = poseFrames(sequence.frames);
      const focus = athleteFraming(frames)!;
      const aspect = sequence.sourceAspectRatio ?? demo.sourceAspectRatio;
      for (const [width, height] of [[294, 176], [368, 221], [686, 195]]) {
        const base = contentRect(width, height, aspect, 1);
        const first = athleteRect(width, height, base, focus, 0);
        expect(first.width / first.height).toBeCloseTo(aspect);
        if (sequence.key === "dribbling" || sequence.key === "sprint") expect(first.width / base.width).toBeGreaterThan(3);
        const fits = frames.every((points, frame) => {
          const rect = athleteRect(width, height, base, focus, frame);
          if (rect.width !== first.width || rect.height !== first.height || rect.y !== first.y) return false;
          return points.every(point => {
            if (point.x === null || point.y === null) return true;
            const x = rect.x + point.x * rect.width, y = rect.y + point.y * rect.height;
            return x >= 0 && x <= width && y >= 0 && y <= height;
          });
        });
        expect(fits).toBe(true);
      }
    });
  }

  it("keeps the person and ball visible across a gap in tracking", () => {
    const tracking = parseTracking({ frameCount: 5, frames: [
      { index: 1, person: { x: .1, y: .4, w: .06, h: .14 }, ball: { x: .22, y: .52, w: .03, h: .03 } },
      { index: 3, person: { x: .88, y: .4, w: .06, h: .14 } },
    ] });
    const focus = athleteFraming([], tracking)!;
    const base = contentRect(368, 221, 1920, 1080);
    const rects = [0, 1, 2, 3, 4].map(frame => athleteRect(368, 221, base, focus, frame));
    expect(rects[1].width).toBeGreaterThan(base.width);
    expect(rects[1].x + rects[1].width * .1).toBeGreaterThan(0);
    expect(rects[1].x + rects[1].width * .25).toBeLessThan(368);
    expect(rects[2].x).toBeLessThan(rects[1].x);
    expect(rects[2].x).toBeGreaterThan(rects[3].x);
    expect(rects[3].x + rects[3].width * .94).toBeLessThan(368);
    expect(rects.every(rect => Number.isFinite(rect.x))).toBe(true);
  });

  it("keeps a dribbling ball in view when the player is briefly lost", () => {
    const person = { x: .39, y: .50, w: .04, h: .10 };
    const ball = { x: .50, y: .58, w: .02, h: .02 };
    const tracking = parseTracking({ frames: [{ person }, { ball }, { person }] });
    const focus = athleteFraming([], tracking)!;
    const base = contentRect(368, 221, 1920, 1080);
    const gap = athleteRect(368, 221, base, focus, 1);
    expect(gap.width).toBeGreaterThan(base.width);
    expect(gap.x + gap.width * .41).toBeGreaterThanOrEqual(0);
    expect(gap.x + gap.width * (ball.x + ball.w)).toBeLessThanOrEqual(368);
    expect(athleteFraming([], parseTracking({ frames: [{ ball }] }))).toBeNull();
  });

  it("retains the full frame when detections are missing or the athlete already fills it", () => {
    expect(athleteFraming([])).toBeNull();
    expect(athleteFraming(poseFrames([[[.2, .3], [.7, .9, 0, 0]]]))).toBeNull();
    const focus = athleteFraming(poseFrames([[[.1, 0], [.9, 1]]]))!;
    const base = contentRect(320, 180, 1920, 1080);
    expect(athleteRect(320, 180, base, focus, 0)).toEqual(base);
  });
});

describe("pose timing contract", () => {
  it.each([30, 60, 120])("uses declared %i fps, never video-duration stretching", fps => {
    const clock = poseTimeline({ framesPerSecond: fps, videoStartTimeSeconds: 2 }, fps + 1);
    expect(clock.times[0]).toBe(2); expect(clock.times.at(-1)).toBe(3);
    expect(frameAtTime(clock, 2.5)).toBe(fps / 2); expect(frameAtTime(clock, 100)).toBe(fps);
  });
  it("prefers validated per-frame timestamps for variable frame rate", () => {
    const clock = poseTimeline({ frameTimestampsSeconds: [0, .01, .06, .09], framesPerSecond: 120 }, 4);
    expect(clock.source).toBe("timestamps"); expect(frameAtTime(clock, .05)).toBe(1); expect(frameAtTime(clock, .06)).toBe(2);
  });
  it("accepts native millisecond PTS without rebasing or discarding dropped-frame slots", () => {
    const clock = poseTimeline({ frameTimestampsMs: [1500, 1510, 1560, 1590], fps: 120 }, 4);
    expect(clock.times).toEqual([1.5, 1.51, 1.56, 1.59]);
    expect(frameAtTime(clock, 1.55)).toBe(1);
    expect(poseTimeline({ frameTimestampsMs: [0, 86400001] }, 2).source).toBe("unavailable");
    expect(poseTimeline({ frameTimestampsMs: [0, 0] }, 2).source).toBe("unavailable");
  });
  it("rejects missing/invalid timing without inventing 30 or 120 fps", () => {
    for (const meta of [{}, { fps: 0 }, { fps: -1 }, { fps: false }, { frameTimestamps: [0, null] }, { frameTimestamps: [1, 0] }]) expect(poseTimeline(meta, 2).source).toBe("unavailable");
    expect(frameAtTime(poseTimeline({}, 0), 10)).toBe(0);
  });
});
