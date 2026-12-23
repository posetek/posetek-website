import { describe, expect, it } from 'vitest';
import type { Lap, PassSampleData, Shot } from './pass-scene';
import type { TechniqueRow } from './reviewed-technique';
import { practiceFocus } from './practice-focus';

const pass: TechniqueRow = {
  player: 'player', event: 'event', take: 'take', id: 'rep', recordedAt: 0, number: 3, video: null, replay: null,
  drill: 'passing', speed: 14.84, hit: true, accuracy: 93.53, interval: null, crossingX: null, touchCount: null,
  courseTime: null, efficiency: null, isGoal: null, shotScore: null,
};
const d1: NonNullable<PassSampleData['reference']> = {
  track: { times: [], audit: 0, pose: [], ball: [], gate: null }, mirrored: false, mean: null, side: 'Left',
  metrics: { accuracy: 70.32, speed: 15.743 }, manual: '0.68–0.75',
};
const rep: PassSampleData = { ...d1, title: 'Compare with D1', time: '0.82 s', manual: '0.50–0.58', reference: d1 };
const shot: TechniqueRow = { ...pass, drill: 'shooting', isGoal: true, hit: null, accuracy: 69, speed: 18.42 };
const other: Shot = { sourceTakeId: 'other', replaySha256: '', line: 1, goal: [], cross: [0, 0, 0], isGoal: true };
const goal = { ...d1, shot: other, metrics: { accuracy: 96, speed: 20.41 } };

describe('D1 practice focus', () => {
  it('hides advice when the selected comparison is off or no supported gap remains', () => {
    expect(practiceFocus(pass, rep)).toBeUndefined();
    expect(practiceFocus(pass, rep, { ...d1, metrics: {} })).toBeUndefined();
    expect(practiceFocus({ ...pass, speed: 15.74 }, rep, d1)).toBeUndefined();
    expect(practiceFocus({ ...pass, speed: 16 }, rep, d1)).toBeUndefined();
    expect(practiceFocus({ ...pass, drill: 'mastery' }, rep, d1)).toBeUndefined();
  });

  it('uses ball speed without inferring an exact difference from a hand-timed range', () => {
    expect(practiceFocus(pass, rep, d1)).toEqual({
      column: 1, title: 'Add 0.90 m/s to match D1’s pass',
    });
    expect(practiceFocus({ ...pass, hit: null }, rep, d1)?.title).toBe('Add 0.90 m/s to match D1’s pass');
  });

  it('prioritizes a confirmed miss, then the gap in displayed accuracy points', () => {
    expect(practiceFocus({ ...pass, hit: false, accuracy: 0 }, rep, d1)?.title).toBe('Aim for the center of the gate');
    const focus = practiceFocus({ ...pass, accuracy: 70.32 }, rep, { ...d1, metrics: { accuracy: 93.53 } });
    expect(focus?.title).toBe('Pass accuracy · 24 points below D1');
    expect(practiceFocus({ ...shot, isGoal: false }, rep, goal)?.title).toBe('Get the shot on target');
    expect(practiceFocus(shot, rep, goal)).toEqual({
      column: 2, title: 'Shot placement · 27 points below D1',
    });
    expect(practiceFocus({ ...shot, accuracy: 95, isGoal: null }, rep, goal)?.title).toBe('Shot placement · 1 point below D1');
    expect(practiceFocus({ ...shot, accuracy: 96 }, rep, goal)?.title).toBe('Add 1.99 m/s to match D1’s shot');
  });

  it('isolates the slowest individual section even when the cumulative gap shrinks', () => {
    const run: TechniqueRow = { ...pass, drill: 'dribbling', touchCount: 6 };
    const lap = { start: 1.978, middle: 3.908, outer: 4.352, finish: 5.287 };
    const compare = (otherLap: Lap) => practiceFocus(run, { ...rep, lap }, { ...d1, lap: otherLap });
    expect(compare({ start: 2.034, middle: 3.614, outer: 4.457, finish: 5.293 })).toEqual({
      column: 0, title: 'D1 was about 0.35 s faster to the middle gate',
    });
    expect(compare({ ...lap, middle: 4.208 })?.title).toBe('D1 was about 0.30 s faster between gates');
    expect(compare({ ...lap, outer: 4.752 })?.title).toContain('faster on the return');
    expect(compare(lap)).toBeUndefined();
    expect(practiceFocus(run, { ...rep, lap }, d1)).toBeUndefined();
  });
});
