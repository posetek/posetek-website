import { describe, expect, it } from 'vitest';
import { hipGap, liveTouches, parseSolo, parseTrial, passFrame, timeComparison } from './pass-scene';

const row = {
  id: 2, drill: 'Pass', stats: { zoneSeconds: 1.83226, speed: 9.34948 },
  cross: { position: [1.21,4,.11], label: 'Right gate', margin: .35094 },
  stamps: [[41,1,.2,0],[45,5,.21,.01],[49,9,.22,.02]], audit: 1,
  pose: [[.2, Array(51).fill(500), 0, null, 0, []], [.22, Array(51).fill(1000), 0, null, 0, []]],
  ball: [[.2,0,[0,0,.11],'paired','roll',1,0],[.22,0,[1,1,.11],'paired','roll',1,0]],
};

describe('Technique Lab sample pass', () => {
  it('uses camera A timestamps, converts joints once and keeps ball and gate in meters', () => {
    const pass = parseSolo(JSON.stringify(row))!;
    expect(pass).toMatchObject({ title: 'Solo replay', time: '1.83 s', speed: '9.35 m/s', side: 'Right gate', clearance: '0.35 m' });
    const middle = passFrame(pass.track!, pass.track!.audit);
    expect(middle.joints![7][0]).toBeCloseTo(.75);
    expect(middle.position![0]).toBeCloseTo(.5);
    expect(middle.position![2]).toBe(.11);
    expect(pass.track!.gate).toEqual(row.cross.position);
  });

  it('hides the ball across breaks while retaining the score and valid endpoints', () => {
    const track = parseSolo(JSON.stringify(row))!.track!;
    track.ball[1].gap = true;
    expect(passFrame(track, 1).position).toBeNull();
    expect(passFrame(track, 2).position).toEqual([1,1,.11]);
    track.ball[1].gap = false;
    track.ball[1].segment++;
    expect(passFrame(track, 1).position).toBeNull();
    track.ball[1].segment--;
    track.ball[1].t = .4;
    expect(passFrame(track, 1).position).toBeNull();
  });

  it('preserves results without tracks and rejects unrelated sessions', () => {
    expect(parseSolo(JSON.stringify({ ...row, ball: [], stats: { speed: 0 } })))
      .toMatchObject({ time: '—', speed: '0.00 m/s', track: null });
    expect(parseSolo(JSON.stringify({ ...row, id: 3 }))).toBeNull();
    expect(parseSolo(JSON.stringify({ rep: 2, drill: 'Pass', value: .99 }))).toBeNull();
  });
});

describe('Trial pass comparison', () => {
  const trial = (rep: number, anchor: number, gateX: number) => ({
    rep, ref: 2, drill: 'Pass', anchor, duration: 4.104583, gateX, cross: [gateX, 4, .11],
    value: rep === 3 ? .81805 : .98558, speed: rep === 3 ? 14.8439 : 15.74288,
    pose: Array.from({ length: 49 }, (_, i) => [
      anchor + (i - 24) / 60, Array.from({ length: 17 }, (_, k) => [rep === 3 ? .25 : .5, k, 1]), 0,
    ]),
    points: [[anchor, 0, gateX, 2, .11, 0], [anchor + .05, 0, gateX, 3, .11, 1]],
  });
  const a = trial(3, 1.74229, -1.17), b = trial(2, 1.80885, .88);
  const compare = (r = a, ref = b) => parseTrial(JSON.stringify(r), JSON.stringify(ref))!;

  it('synchronizes on entry and mirrors only the D1 track, including anatomical sides', () => {
    const rep = compare(), d1 = rep.reference!, frame = rep.track!.audit;
    expect(rep.title).toBe('Compare with D1');
    expect(rep.time).toBe('0.82 s');
    expect(rep.track!.times[frame]).toBe(a.anchor);
    expect(rep.track!.times.at(-1)).toBe(a.duration);
    expect(d1.side).toBe('Right');
    expect(d1.track.gate).toEqual([-.88,4,.11]);
    const ghost = passFrame(d1.track, frame);
    expect(ghost.joints![1]).toEqual([-.5,2,1]);
    expect(ghost.position).toEqual([-.88,2,.11]);
    expect(passFrame(d1.track, frame + 1).position![1]).toBeCloseTo(2 + 1/3);
    expect(hipGap(passFrame(rep.track!, frame).joints, ghost.joints)).toBeCloseTo(.75);
    expect(d1.mean).toBeCloseTo(.75);
    expect(compare(a, { ...b, gateX: 0 }).reference?.mirrored).toBe(false);
    expect(compare(a, { ...b, gateX: -1 }).reference?.mirrored).toBe(false);
  });

  it('describes the time difference without treating a lower time as worse', () => {
    expect(timeComparison(.81805, .98558)).toBe('0.17 s faster to the gate');
    expect(timeComparison(1.005, .984)).toBe('0.02 s slower to the gate');
    expect(timeComparison(.901, .902)).toBe('Same time to the gate');
    expect(timeComparison(.82)).toBeNull();
  });

  it('withholds unsupported frames, short means and comparisons across sessions', () => {
    const rep = compare(a, { ...b, pose: b.pose.slice(0, 4), points: [b.points[0], [b.anchor+.05,1,1,4,0,0]] });
    const d1 = rep.reference!;
    expect(d1.mean).toBeNull();
    expect(passFrame(d1.track, rep.track!.audit).joints).toBeNull();
    expect(passFrame({ ...d1.track, times: [a.anchor + .025] }, 0).position).toBeNull();
    expect(parseTrial(JSON.stringify(a), JSON.stringify(row))?.reference).toBeUndefined();
    expect(parseTrial(JSON.stringify(row), JSON.stringify(b))).toBeNull();
  });

  it('derives estimated splits only from an unambiguous original impact', () => {
    const impact = [.21,0,[0,0,.11],'paired','possible impact',1,0];
    const original = (ball: unknown[]) => parseSolo(JSON.stringify({ ...row, cross: { ...row.cross, t: .56 }, ball }))!;
    expect(original([impact]).metrics.flight).toBeCloseTo(.35);
    expect(original([impact]).metrics.control).toBeCloseTo(1.48226);
    expect(original([impact, impact]).metrics.control).toBeUndefined();
    expect(original([]).metrics.flight).toBeUndefined();
  });
});

describe('Dribbling samples', () => {
  const trial = (rep: number, anchor: number, value: number, touches: number[]) => ({
    drill: 'Dribble', rep, ref: 10, mark: 'Entry', anchor, duration: 8, courseOK: true,
    middleSplit: rep === 11 ? 1.93 : 1.58, turnSplit: rep === 11 ? 2.37 : 2.42,
    finish: anchor + value, value, outerX: 1.08, turnClearance: .22, cross: [1.08,4,.11],
    touchTimes: touches.map(t => t + anchor), touchCount: touches.length,
    pose: [[anchor, Array.from({ length: 17 }, () => [.25,0,1]), 0]],
    points: [[anchor,0,.25,0,.11,0]],
  });
  const athlete = trial(11, 2, 3.31, [.125,.5,1.25,1.75,2.1,3]);
  const reference = JSON.stringify(trial(10, 2.5, 3.26, [.004,.75,1.25,1.75,2.1,2.5,3]));
  const course = {
    standing: true, start: { t: .5 }, middle: { t: 3.49 }, outer: { t: 5.08 }, finish: { t: 6.73 },
    touches: [.5,1,2,3,3.25,4,6],
  };
  const standing = {
    ...row, drill: 'Dribble', id: 'lap', cross: null, stats: { course, touches: 7 },
    stamps: Array.from({ length: 9 }, (_, t) => [null,null,t,null]),
    ball: [row.ball[0], [7,0,[1,1,.11],'observed','',null,1]],
  };

  it('aligns the ghost at entry and keeps independent splits, finishes and touch counts on rewind', () => {
    const rep = parseTrial(JSON.stringify(athlete), reference, 'Dribble')!;
    const lap = rep.lap!, track = rep.track!, d1 = rep.reference!, ghost = d1.lap!;
    expect(track.times[track.audit]).toBe(lap.start);
    expect(ghost.start).toBe(lap.start);
    expect(d1.mirrored).toBe(false);
    expect(passFrame(d1.track, track.audit).position).toEqual([.25,0,.11]);
    expect(track.times).toEqual(expect.arrayContaining([lap.middle, lap.outer, lap.finish]));
    expect(lap.middle - lap.start).toBeCloseTo(1.93);
    expect(lap.outer - lap.start).toBeCloseTo(2.37);
    expect(ghost.middle - lap.start).toBeCloseTo(1.58);
    expect(ghost.outer - lap.start).toBeCloseTo(2.42);
    expect(rep.metrics.time).toBeCloseTo(3.31);
    expect(d1.metrics.time).toBeCloseTo(3.26);
    expect(rep.metrics.clearance).toBe(.22);
    expect(timeComparison(rep.metrics.time, d1.metrics.time, true)).toBe('0.05 s slower on the lap');
    expect(liveTouches(lap, lap.start)).toBe('0 / 6');
    expect(liveTouches(ghost, lap.start + .005)).toBe('1 / 7');
    expect(liveTouches(lap, lap.start + .125)).toBe('1 / 6');
    expect(liveTouches(lap, lap.finish)).toBe('6 / 6');
    expect(liveTouches(ghost, lap.finish)).toBe('7 / 7');
    expect(liveTouches(lap, lap.middle)).toBe('4 / 6');
  });

  it('keeps the standing start on the single-camera clock and hides gaps in ball tracking', () => {
    const rep = parseSolo(JSON.stringify(standing), 'Dribble')!;
    const lap = rep.lap!, track = rep.track!;
    expect(rep).not.toHaveProperty('reference');
    expect(rep.metrics.time).toBeCloseTo(6.23);
    expect(track.times[track.audit]).toBe(0);
    expect(track.times).toEqual(expect.arrayContaining([3.49, 5.08, 6.73]));
    expect(passFrame(track, track.times.indexOf(lap.middle)).position).toBeNull();
    expect(liveTouches(lap, 0)).toBe('0 / 7');
    expect(liveTouches(lap, lap.start)).toBe('1 / 7');
    expect(liveTouches(lap, lap.finish)).toBe('7 / 7');
    expect(liveTouches(lap, lap.middle)).toBe('5 / 7');
  });

  it('rejects out-of-order gates and distinguishes missing touch data from zero touches', () => {
    const compare = (changes: Partial<typeof athlete>) =>
      parseTrial(JSON.stringify({ ...athlete, ...changes }), reference, 'Dribble');
    expect(parseSolo(JSON.stringify(standing))).toBeNull();
    expect(parseTrial(JSON.stringify(athlete), reference)).toBeNull();
    expect(compare({ turnSplit: 1 })).toBeNull();
    expect(liveTouches(compare({ touchCount: 7 })!.lap!, 6)).toBe('—');
    expect(liveTouches(compare({ touchCount: 0, touchTimes: [] })!.lap!, 6)).toBe('0 / 0');
  });
});
