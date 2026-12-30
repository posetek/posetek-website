import { describe, expect, it } from 'vitest';
import type { PassTrack, Point } from './pass-scene';
import { cameraFraming, prepareReplayTrack } from './replay-motion';

function sample(): PassTrack {
  const times = [0, .05, .1, .15, .2];
  const pose = times.map(t => {
    const joints: Point[] = [[t, 0, 1.7]];
    for (let j = 1; j < 17; j += 2) {
      const z = 1.5 - j * .09;
      joints.push([t - .2, 0, z], [t + .2, 0, z]);
    }
    return { t, joints, planted: [], segment: 0 };
  });
  return { trial: true, pose, ball: [], gate: null, audit: 0, times };
}

function flip(joints: Point[], first = 1, end = 17) {
  for (let j = first; j < end; j += 2) [joints[j], joints[j + 1]] = [joints[j + 1], joints[j]];
}

describe('display-only pose continuity', () => {
  it('repairs isolated label swaps independently and keeps all recorded points', () => {
    const raw = sample();
    flip(raw.pose[1].joints, 1, 7);
    flip(raw.pose[3].joints, 7);
    const original = structuredClone(raw);
    const shown = prepareReplayTrack(raw);
    expect(shown).toEqual(sample());
    expect(raw).toEqual(original);
    expect(shown.pose[1].joints[1]).toBe(raw.pose[1].joints[2]);
    expect(shown.pose[1].joints[7]).toBe(raw.pose[1].joints[7]);
    expect(shown.times).toBe(raw.times);
    expect(shown.ball).toBe(raw.ball);
  });

  it('handles brief consecutive swaps without changing steady poses or introducing a flip at the end', () => {
    const raw = sample();
    flip(raw.pose[1].joints);
    flip(raw.pose[2].joints);
    expect(prepareReplayTrack(raw)).toEqual(sample());
    flip(raw.pose[2].joints);
    flip(raw.pose[3].joints);
    expect(prepareReplayTrack(raw)).toEqual(sample());
  });

  it('leaves actual turns and uncertain orientation alone', () => {
    const raw = sample();
    raw.pose.forEach(({ joints }, i) => {
      const angle = i * Math.PI / 4;
      for (const p of joints) {
        p[1] = p[0] * Math.sin(angle);
        p[0] *= Math.cos(angle);
      }
    });
    expect(prepareReplayTrack(raw)).toEqual(raw);
    const unclear = sample();
    flip(unclear.pose[2].joints, 1, 7);
    unclear.pose[2].joints[1] = unclear.pose[2].joints[2];
    expect(prepareReplayTrack(unclear)).toEqual(unclear);
  });

  it('preserves crossed limbs, sustained changes of direction and unbracketed endpoints', () => {
    const raw = sample();
    flip(raw.pose[1].joints, 3, 7);
    flip(raw.pose[1].joints, 9);
    flip(raw.pose[3].joints);
    flip(raw.pose[4].joints);
    expect(prepareReplayTrack(raw)).toEqual(raw);
  });

  it('does not override contacts, audit frames or discontinuities', () => {
    const raw = sample();
    flip(raw.pose[2].joints);
    raw.audit = 2;
    expect(prepareReplayTrack(raw)).toEqual(raw);
    raw.audit = 0;
    raw.contactTimes = [.11];
    expect(prepareReplayTrack(raw).pose[2].joints.slice(7)).toEqual(raw.pose[2].joints.slice(7));
    raw.contactTimes = undefined;
    raw.pose[2].planted = [11];
    expect(prepareReplayTrack(raw)).toEqual(raw);
    raw.pose[2].planted = [];
    raw.pose[3].segment++;
    expect(prepareReplayTrack(raw)).toEqual(raw);
    raw.pose[3].segment--;
    raw.pose[1].t = .03;
    expect(prepareReplayTrack(raw)).toEqual(raw);
  });
});

const plane = ([x, , z]: Point) => [x, z];
const frame = (track: PassTrack, t: number) => cameraFraming(track, t, plane, 326, 184);

describe('follow camera', () => {
  it('holds framing through a ball dropout and then returns to normal regardless of seek order', () => {
    const track = sample();
    track.times.push(.8);
    track.ball.push({ t: .15, point: [10, 0, .2], observed: true, segment: 0, gap: false });
    const lastSeen = frame(track, .15);
    const dropout = frame(track, .17);
    expect(dropout.scale / lastSeen.scale).toBeCloseTo(1, 2);
    expect(frame(track, .8).scale).toBeGreaterThan(2 * lastSeen.scale);
    expect(frame(track, .37).scale).toBeGreaterThan(dropout.scale);
    expect(frame(track, .17)).toEqual(dropout);
  });

  it('keeps both distant figures in the viewport, including outstretched arms', () => {
    const track = sample(), ghost = sample();
    for (const pose of ghost.pose) for (const p of pose.joints) p[0] += 7;
    track.pose[2].joints[5][2] = 6;
    const { cx, cy, scale } = cameraFraming(track, .1, plane, 326, 184, false, ghost);
    for (const path of [track, ghost]) {
      for (const [x, , z] of path.pose[2].joints) {
        expect(Math.abs(x - cx) * scale).toBeLessThan(163);
        expect(Math.abs(z - cy) * scale).toBeLessThan(92);
      }
    }
  });

  it('keeps the feet visible even when the ball travels far beyond the player', () => {
    const track = sample();
    track.shooting = true;
    track.ball.push({ t: .1, point: [50, 0, 22], segment: 0, gap: false });
    const { cx, cy, scale } = frame(track, .1);
    expect(scale).toBeGreaterThan(18);
    for (const [x, , z] of track.pose[2].joints.slice(11)) {
      expect(Math.abs(x - cx) * scale).toBeLessThan(150);
      expect(Math.abs(z - cy) * scale).toBeLessThan(78);
    }
  });

  it('does not let hidden estimated positions affect framing', () => {
    const track = sample();
    const nominal = frame(track, .1);
    track.ball.push({ t: .1, point: [12, 0, .1], segment: 0, observed: false, gap: false });
    expect(frame(track, .1).scale).toBeLessThan(nominal.scale);
    expect(cameraFraming(track, .1, plane, 326, 184, true)).toEqual(nominal);
    track.run = { start: 0, finish: .2, motion: [] };
    expect(frame(track, .1)).toEqual(nominal);
  });
});
