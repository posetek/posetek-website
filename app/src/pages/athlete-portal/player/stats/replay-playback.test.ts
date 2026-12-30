import { describe, expect, it } from 'vitest';
import { comparisonFrame, passFrame, passFrameAt, type PassTrack, type Point } from './pass-scene';

const pose = (t: number, x: number, segment = 0) => ({
  t, joints: Array.from({ length: 17 }, (): Point => [x, 0, 1]), segment, planted: [],
});
const tracked: PassTrack = {
  times: [1, 1.05, 1.10], audit: 1, trial: true, gate: null, ball: [],
  pose: [pose(1, 0), pose(1.05, .06), pose(1.10, .12)],
};

describe('Technique Lab playback clock', () => {
  it('draws six positions per 50 ms sample at ½× on a 60 Hz display without adding scrub stops', () => {
    const xs = Array.from({ length: 13 }, (_, tick) =>
      passFrameAt(tracked, 1 + tick / 120).joints?.[0][0]);
    xs.forEach((x, frame) => expect(x).toBeCloseTo(frame / 100));
    expect(tracked.times).toEqual([1, 1.05, 1.10]);
    expect(passFrame(tracked, 1).joints).toEqual(tracked.pose[1].joints);
  });

  it('samples both figures at the same time despite different capture rates', () => {
    const reference = { ...tracked, pose: [pose(1, 1), pose(1.01667, 1.02), pose(1.03333, 1.04)] };
    const t = 1.025;
    expect(passFrameAt(reference, t).joints?.[0][0]).toBeCloseTo(1.03);
    expect(passFrameAt(tracked, t).joints?.[0][0]).toBeCloseTo(.03);
  });

  it('can revisit a shared frame when one recording ends early or starts late', () => {
    expect(comparisonFrame(tracked, tracked)).toBe(1);
    const late = { ...tracked, pose: [pose(1.10, 1)] };
    expect(comparisonFrame(tracked, late)).toBe(2);
    expect(comparisonFrame(tracked, { ...tracked, pose: [pose(1, 0)] })).toBe(0);
    expect(comparisonFrame(late, { ...tracked, pose: [pose(1, 0)] })).toBe(-1);
  });

  it('never bridges a segment boundary or a missing pose interval', () => {
    const split = { ...tracked, pose: [pose(1, 0), pose(1.05, .06, 1)] };
    expect(passFrameAt(split, 1.025).joints).toBeNull();
    expect(passFrameAt({ ...tracked, pose: [pose(1, 0), pose(1.10, .12)] }, 1.05).joints).toBeNull();
  });
});
