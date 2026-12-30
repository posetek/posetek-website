import { describe, expect, it } from 'vitest';
import { liveCount, liveSpeed, passFrame } from './pass-scene';
import { overlay, typical, type Phase } from './movement';
import { techniqueRow, techniqueSample, replayHash } from './reviewed-technique';

const folder = 'player/station-results/testing_event_technique_receivePass/rep/';
const summary = {
  playerDocId: 'player', testingEventId: 'event', sourceTakeId: 'take', repNumber: 3,
  stationId: 'technique', stationType: 'technique', drillType: 'receivePass', sessionId: 'testing_event_technique_receivePass',
  stationSchemaVersion: 1, algorithmVersion: 'technique-v1', recordedAt: { toMillis: () => 123456 },
  reviewStatus: 'reviewed', processingStatus: 'completed', resultsValid: true,
  gateHit: true, gateCrossingXM: -1.25, passAccuracyPct: 100, passSpeedMps: 14.8,
  replayStoragePath: folder + 'replay.v1.json', replayGeneration: '1', replaySha256: 'a'.repeat(64),
  videoStoragePath: folder + 'video.mov', videoGeneration: '2',
};
const read = (changes = {}) => techniqueRow('player', 'rep', { ...summary, ...changes });

describe('reviewed pass summary', () => {
  it('binds reviewed results to the player, session, drill and rep', () => {
    expect(read()).toMatchObject({ player: 'player', id: 'rep', take: 'take', event: 'event', number: 3, recordedAt: 123456 });
    for (const patch of [
      { playerDocId: 'another' }, { testingEventId: 'other' }, { sourceTakeId: '../take' }, { drillType: 'receiveTurn' },
      { recordedAt: '2026-12-20' }, { stationSchemaVersion: 2 }, { repNumber: 11 }, { repNumber: true },
      { reviewStatus: 'pending' }, { processingStatus: 'failed' }, { resultsValid: false }, { failedAttempt: true },
      { resultStatus: { duplicate: true } },
    ]) expect(read(patch)).toBeNull();
  });

  it('preserves the measurements if either private media path is invalid', () => {
    expect(read()).toMatchObject({
      video: { path: summary.videoStoragePath, generation: '2', mime: 'video/quicktime' },
      replay: { path: summary.replayStoragePath, generation: '1', sha256: summary.replaySha256 },
    });
    expect(read({ videoStoragePath: folder + 'video.mp4' })?.video?.mime).toBe('video/mp4');
    expect(read({ videoStoragePath: folder + 'other.mov', replayStoragePath: 'other/' + summary.replayStoragePath }))
      .toMatchObject({ speed: 14.8, video: null, replay: null });
    expect(read({ videoGeneration: null, replaySha256: 'bad' })).toMatchObject({ video: null, replay: null });
  });

  it('matches iPhone media eligibility while keeping scores for invalid object versions', () => {
    for (const generation of [null, '', '0', '01', 'bad', '18446744073709551616']) {
      expect(read({ videoGeneration: generation, replayGeneration: generation }))
        .toMatchObject({ speed: 14.8, video: null, replay: null });
    }
  });

  it('keeps confirmed outcomes separate from verified scores, unclear crossings and missing timing', () => {
    expect(read()).toMatchObject({ interval: null, accuracy: 100, hit: true });
    expect(read({ firstTouchToPassS: 0, gateCrossingXM: 0, gateHit: false, passAccuracyPct: 0 }))
      .toMatchObject({ interval: 0, accuracy: 0, hit: false });
    expect(read({ gateCrossingXM: undefined, gateHit: false })).toMatchObject({ hit: false, accuracy: null });
    expect(read({ passAccuracyPct: 80, passSpeedMps: -1 })).toMatchObject({ hit: true, accuracy: null, speed: null });
    for (const sign of [-1, 1]) {
      expect(read({ gateCrossingXM: sign * 1.25 })?.accuracy).toBe(100);
      expect(read({ gateCrossingXM: sign * 1.65, gateHit: false, passAccuracyPct: 18 })?.accuracy).toBeCloseTo(18);
      for (const gateHit of [true, false]) {
        expect(read({ gateCrossingXM: sign * 1.64, gateHit })).toMatchObject({ hit: null, accuracy: null, crossingX: null });
      }
    }
  });
});

const player = { sourceTakeId: 'take', entry: 1, strike: 1.3, gate: 1.5, manual: [.50, .58] };
const d1 = { sourceTakeId: 'd1', entry: 2, strike: 2.55, gate: 2.75, manual: [.68, .75],
  gateCrossingXM: 1, passAccuracyPct: 80, passSpeedMps: 15.7 };

function track({ sourceTakeId, entry, gate }: typeof player) {
  const joints = Array.from({ length: 17 }, (_, i) => [.2, i, 1]);
  return {
    schemaVersion: 1, drillType: 'receivePass', sourceTakeId, window: [entry, gate],
    pose: [entry - .9, entry - .12, entry, entry + .031, entry + .083, gate + .1].map(t => ({ t, segment: 0, joints })),
    points: [entry, entry + .083, gate].map(t => ({ t, segment: 0, position: [.4, 2, .11], observed: true, source: 'paired' })),
    motion: [], touches: [], phases: [],
  };
}

const rep = track(player), replay = JSON.stringify(rep);
async function review(ref = d1) {
  const reference = JSON.stringify(track(ref));
  const replaySha256 = await replayHash(new TextEncoder().encode(reference));
  return { context: JSON.stringify({ player, reference: { ...ref, replaySha256 } }), reference };
}

describe('reviewed Ball Mastery sets', () => {
  const set = {
    stationId: 'ballMastery', stationType: 'ballMastery', algorithmVersion: 'mastery-v1',
    drillType: 'BM-001', sessionId: 'testing_event_ballMastery_BM-001',
    masteryCount: 64, masteryDurationS: 30, masteryUnit: 'touches',
  };

  it('keeps the drill unit and derives the rate from the actual set duration, including zero counts', () => {
    expect(read(set)?.mastery).toEqual({ code: 'BM-001', title: 'Toe Taps', unit: 'touches', count: 64, seconds: 30, rate: 64 / 30 });
    expect(read({ ...set, masteryCount: 0, masteryRatePerS: 0 })?.mastery).toMatchObject({ count: 0, rate: 0 });
    const units = { 'BM-001': 'touches', 'BM-002': 'reps', 'BM-003': 'rolls', 'BM-004': 'circles',
      'BM-006': 'reps', 'BM-007': 'reps', 'BM-008': 'reps' };
    for (const [drillType, unit] of Object.entries(units)) {
      const fields = { ...set, drillType, sessionId: 'testing_event_ballMastery_' + drillType, masteryDurationS: 12.5 };
      expect(read({ ...fields, masteryUnit: unit, masteryRatePerS: 5.12 })?.mastery)
        .toMatchObject({ code: drillType, unit, count: 64, seconds: 12.5, rate: 5.12 });
      expect(read({ ...fields, masteryUnit: unit === 'touches' ? 'reps' : 'touches' })).toBeNull();
    }
  });

  it('rejects incomplete, unreviewed, misbound or inconsistent sets', () => {
    for (const change of [
      { drillType: 'BM-005', sessionId: 'testing_event_ballMastery_BM-005', masteryUnit: 'reps' },
      { stationId: 'technique' }, { stationType: 'technique' }, { algorithmVersion: 'technique-v1' },
      { sessionId: 'testing_other_ballMastery_BM-001' }, { playerDocId: 'someone' }, { processingStatus: 'skipped' },
      { reviewStatus: 'pending' }, { resultsValid: false }, { masteryCount: undefined }, { masteryCount: false },
      { masteryCount: -1 }, { masteryCount: .5 }, { masteryCount: Number.MAX_SAFE_INTEGER + 1 },
      { masteryDurationS: 0 }, { masteryDurationS: Infinity }, { masteryRatePerS: 2.13 }, { masteryRatePerS: null },
      { masteryRatePerS: NaN }, { masteryRatePerS: '2.13333' }, { masteryCount: 0, masteryRatePerS: -.00001 },
    ]) expect(read({ ...set, ...change })).toBeNull();
  });

  it('keeps the set summary and optional camera separate from Technique replays', async () => {
    const path = 'player/station-results/' + set.sessionId + '/rep/';
    expect(read(set)).toMatchObject({ drill: 'mastery', video: null, speed: null, hit: null, touchCount: null });
    const row = read({ ...set, videoStoragePath: path + 'video.mp4', replayStoragePath: path + 'replay.v1.json' })!;
    expect(row).toMatchObject({ video: { path: path + 'video.mp4' }, replay: null });
    await expect(techniqueSample(row, replay)).resolves.toBeNull();
  });
});

describe('reviewed pass replay', () => {
  it('labels fitted samples and blends, keeping only nearby observations when filtered', async () => {
    const data = track(player);
    data.points.splice(1, 0, { t: 1.04, segment: 0, position: [.8, 2, .11], observed: false, source: 'fit' });
    const pass = (await techniqueSample(read()!, JSON.stringify(data)))!.track!;
    expect(passFrame(pass, 0)).toMatchObject({ estimated: false, position: [.4, 2, .11] });
    expect(passFrame(pass, 1).estimated).toBe(true);
    expect(passFrame(pass, 1).position![0]).toBeCloseTo(.71);
    expect(passFrame(pass, 1, true).position).toBeNull();
    expect(passFrame(pass, 2, true).position).toEqual([.4, 2, .11]);
    expect(passFrame(pass, 1, true).joints).toEqual(passFrame(pass, 1).joints);
  });

  it('uses the source timestamps and leaves tracking gaps blank without inferring contact or entry', async () => {
    const solo = await techniqueSample(read()!, replay);
    expect(solo?.track?.times).toEqual([1, 1.031, 1.083, 1.5]);
    expect(solo?.metrics.time).toBeUndefined();
    expect(solo?.manual).toBeUndefined();
    expect(solo?.reference).toBeUndefined();
    expect(passFrame(solo!.track!, 1).position).toBeNull();
    expect(passFrame(solo!.track!, 2).position).toEqual([.4, 2, .11]);
  });

  it('aligns just the entry, mirrors D1 joints and ball, and includes both gate frames', async () => {
    const sample = (await techniqueSample(read()!, replay, await review()))!;
    const track = sample.track!, ref = sample.reference!;
    expect(sample).toMatchObject({ title: 'Compare with D1', manual: '0.50–0.58', time: '0.50 s', metrics: { accuracy: 100 } });
    expect(ref).toMatchObject({ side: 'Right', mirrored: true, manual: '0.68–0.75', metrics: { time: .75, accuracy: 80, speed: 15.7 } });
    expect(ref.metrics.control).toBeCloseTo(.55);
    expect(track.times).toEqual([.88, 1, 1.031, 1.083, 1.5, 1.6, 1.75]);
    expect(ref.track.times).toBe(track.times);
    expect(track.times[track.audit]).toBe(player.entry);
    expect(ref.track.gate).toEqual([-1, 4, .11]);
    const frame = passFrame(ref.track, track.audit);
    expect(frame.joints![1]).toEqual([-.2, 2, 1]);
    expect(frame.position).toEqual([-.4, 2, .11]);
    expect(passFrame(ref.track, track.times.length - 1).position).not.toBeNull();
    const same = await techniqueSample(read()!, replay, await review({ ...d1, gateCrossingXM: -1, gate: 2.4, strike: 2.3 }));
    expect(same?.reference?.mirrored).toBe(false);
    expect(same?.track?.times.at(-1)).toBe(player.gate);
  });

  it('rejects wrong takes or corrupt tracks and falls back to solo when only D1 is invalid', async () => {
    for (const patch of [
      { sourceTakeId: 'different' }, { window: [2, 1] }, { pose: [null] }, { points: [...rep.points].reverse() },
      { pose: [{ ...rep.pose[0], joints: [[0, 0, 0]] }] }, { points: [{ ...rep.points[0], segment: -1 }] },
    ]) expect(await techniqueSample(read()!, JSON.stringify({ ...rep, ...patch }))).toBeNull();
    const valid = await review();
    const damaged = await techniqueSample(read()!, replay, { ...valid, reference: valid.reference + ' ' });
    expect(damaged?.manual).toBe('0.50–0.58');
    expect(damaged?.reference).toBeUndefined();
    const wrong = await techniqueSample(read()!, replay, { ...valid, context: valid.context.replace('"d1"', '"other"') });
    expect(wrong?.reference).toBeUndefined();
    const unrelated = await techniqueSample(read()!, replay, { ...valid, context: valid.context.replace('"take"', '"other"') });
    expect(unrelated?.manual).toBeUndefined();
    expect(unrelated?.reference).toBeUndefined();
  });
});

const runRow = (patch = {}) => read({
  sessionId: 'testing_event_technique_receiveTurn', drillType: 'receiveTurn', repNumber: 1,
  replayStoragePath: 'player/station-results/testing_event_technique_receiveTurn/rep/replay.v1.json',
  dribbleSpeedMps: 2.8, touchCount: 2, bodyCoveragePct: 100, pathEfficiencyPct: 89, ...patch,
})!;

function run(entry: number, sourceTakeId: string, speed: number) {
  const finish = entry + (sourceTakeId === 'take' ? 3 : 2.75);
  const data = {
    ...rep, drillType: 'receiveTurn', window: [entry, finish], sourceTakeId,
    pose: [entry, entry + 1 / 60, entry + 2 / 60, finish].map(t => ({ ...rep.pose[0], t })),
    points: [0, 1, 2].map(i => ({ ...rep.points[0], t: entry + i / 60, observed: i !== 1 })),
    motion: [{ t: entry, speed }, { t: entry + 1 }, { t: finish, speed: 4 }],
    touches: [entry + .5, entry + 2].map(t => ({ kind: 'touch', t })),
  };
  const marks = { entry, middle: entry + 1, outer: entry + 2, finish, sourceTakeId, touchCount: 2,
    outerX: sourceTakeId === 'take' ? 1 : -1, replaySha256: summary.replaySha256, dribbleSpeedMps: 2.6 };
  return { marks, data };
}

function phase(t: number, number: number, patch: Partial<Phase> = {}): Phase {
  return { t, number, frame: Math.round(t * 60), kind: 'touch', side: 'right', legLength: .8,
    ball: [.25, 0, -.8], angles: [-10, 50, 45, null, 20, 30],
    joints: Array.from({ length: 17 }, () => [0, 0, 0]), ...patch };
}

describe('movement on the original clock', () => {
  it('selects a real mid-plant nearest the median and aligns the active foot in the player’s size', () => {
    const plants = [10, 80, 50].map((bend, i) => phase(i + 1, i + 1, {
      kind: 'plant', ball: undefined, angles: [null, bend, 50, null, 50, 60],
    }));
    const player = typical({ phases: plants, touches: [], estimated: false }, 'plant')!;
    expect(player).toBe(plants[2]);
    const other = phase(2, 1, { kind: 'plant', side: 'left', legLength: 1, ball: undefined });
    other.joints[13] = [.25, .5, 0];
    other.joints[15] = [.25, -.5, 0];
    const joints = overlay(other, player)!;
    expect(joints[14]).toEqual([0, .4, 0]);
    expect(joints[16]).toEqual([0, -.4, 0]);
    expect(joints[0]).toEqual([.2, 0, 0]);
    expect(other.joints[13]).toEqual([.25, .5, 0]);
    expect(overlay(other, phase(1, 1))).toBeUndefined();
  });

  it('uses verified contact data and summary quality, excluding uncertain or mismatched postures', async () => {
    const { data } = run(1, 'take', 2);
    const row = runRow({ bodyCoveragePct: 97, ballCoveragePct: 92, longestBallGapS: 0, medianComHeightCm: 89 });
    const touches = [{ ...data.touches[0], distanceCm: 0 }, { ...data.touches[1], uncertain: true }];
    const phases = [phase(1.5, 1), phase(3, 2), phase(2, 1), phase(1.5, 1, { legLength: .1 })];
    const sample = await techniqueSample(row, JSON.stringify({ ...data, touches, phases }));
    expect(sample?.movement).toMatchObject({ estimated: false, phases: [phases[0]], touches,
      ballCoveragePct: 92, bodyCoveragePct: 97, longestBallGapS: 0, medianComHeightCm: 89 });
    expect(runRow({ ballCoveragePct: 101, longestBallGapS: -1 })).toMatchObject({ ballCoveragePct: null, longestBallGapS: null });
  });
});

describe('reviewed dribbling', () => {
  const athlete = run(1, 'take', 2.1), ref = run(4, 'd1', 3.8);
  const recording = JSON.stringify(athlete.data), reference = JSON.stringify(ref.data);
  async function notes(changes = {}, ghost = {}) {
    const replaySha256 = await replayHash(new TextEncoder().encode(reference));
    return { reference, context: JSON.stringify({
      player: { ...athlete.marks, ...changes }, reference: { ...ref.marks, replaySha256, ...ghost },
    }) };
  }

  it('binds movement to each original take and aligns the contact ball without shifting its source frame', async () => {
    const review = await notes();
    const player = { ...athlete.marks, phases: [phase(1.5, 1)], touches: athlete.data.touches, bodyCoveragePct: 96,
      ballCoveragePct: 80, longestBallGapS: .12, withheld: [] };
    const d1 = { ...player, ...JSON.parse(review.context).reference, touches: ref.data.touches,
      phases: [phase(4.5, 1, { side: 'left', legLength: 1, ball: [.25, 0, -.8] })] };
    const sample = async (changes = {}, ghost = {}) => techniqueSample(runRow(), recording, {
      ...review, movement: JSON.stringify({ player: { ...player, ...changes }, reference: { ...d1, ...ghost } }),
    });
    const loaded = (await sample())!;
    const a = typical(loaded.movement!, 'touch')!, b = typical(loaded.reference!.movement!, 'touch')!;
    expect(a.t).toBe(1.5);
    expect(b.t).toBe(4.5);
    expect(overlay(b, a)?.[0]).toEqual([.4, 0, 0]);
    expect(loaded.movement?.estimated).toBe(true);
    for (const bad of [{ sourceTakeId: 'other' }, { replaySha256: 'bad' }, { touches: [] }, { phases: [null] }]) {
      const fallback = (await sample(bad, bad))!;
      expect(fallback.movement).toMatchObject({ estimated: false, phases: [], bodyCoveragePct: 100 });
      expect(fallback.reference?.movement).toBeUndefined();
      expect(fallback.reference?.track).toBeDefined();
    }
  });

  it('requires a confirmed course and adequate body coverage to show efficiency', () => {
    expect(runRow()).toMatchObject({ drill: 'dribbling', speed: 2.8, hit: null, accuracy: null, touchCount: 2,
      courseTime: null, efficiency: null, video: null });
    expect(runRow({ courseTimeS: 3, bodyCoveragePct: 91.9 }).efficiency).toBeNull();
    expect(runRow({ courseTimeS: 3, bodyCoveragePct: 92 }).efficiency).toBe(89);
    expect(runRow({ touchCount: .5 }).touchCount).toBeNull();
    expect(runRow({ repNumber: 11 })).toBeNull();
  });

  it('aligns each track once, keeps exact split frames, rewinds touches and stops speed at each finish', async () => {
    const sample = (await techniqueSample(runRow(), recording, await notes()))!;
    const a = sample.track!, b = sample.reference!.track;
    expect(a.times).toBe(b.times);
    expect(a.times).toEqual(expect.arrayContaining([1, 2, 3, 4]));
    expect(a.times.every((t, i) => !i || (t > a.times[i-1] && t - a.times[i-1] <= .03))).toBe(true);
    expect(sample.lap).toMatchObject({ start: 1, middle: 2, outer: 3, finish: 4 });
    expect(sample.reference).toMatchObject({ mirrored: true, lap: { start: 1, finish: 3.75 }, metrics: { speed: 2.6 } });
    expect(passFrame(b, 0).position).toEqual([-.4, 2, .11]);
    expect([liveSpeed(a, 1), liveSpeed(b, 1)]).toEqual([2.1, 3.8]);
    expect([liveSpeed(a, 4), liveSpeed(b, 4)]).toEqual([4, null]);
    for (const track of [a, b]) {
      expect(liveSpeed(track, 1.25)).toBeNull();
      expect(liveSpeed(track, 2)).toBeNull();
      expect([3, 2, 1].map(t => liveCount(track, t))).toEqual(['2 / 2', '1 / 2', '0 / 2']);
      expect(passFrame(track, 1).position).toBeNull();
      expect(passFrame(track, 2).position).not.toBeNull();
      expect(track.ball[1].gap && track.ball[2].gap).toBe(true);
    }
  });

  it('preserves the verified replay when checkpoints or reference evidence are missing or inconsistent', async () => {
    for (const review of [undefined, await notes({ middle: 3.5 }), await notes({ replaySha256: 'bad' }),
      await notes({ sourceTakeId: 'other' }), await notes({ touchCount: 3 })]) {
      const sample = (await techniqueSample(runRow(), recording, review))!;
      expect(sample.lap).toBeUndefined();
      expect(sample.reference).toBeUndefined();
      expect(liveCount(sample.track!, 2)).toBe('1 / 2');
    }
    for (const review of [await notes({}, { outer: 3 }), { ...await notes(), reference: reference + ' ' }]) {
      const sample = (await techniqueSample(runRow(), recording, review))!;
      expect(sample.lap).toBeDefined();
      expect(sample.reference).toBeUndefined();
    }
    expect(await techniqueSample(runRow(), replay)).toBeNull();
  });

  it('withholds ambiguous or unsupported readings and distinguishes a measured zero', async () => {
    const { data } = athlete;
    const motion = [data.motion[0], data.motion[0]];
    for (const t of [.9, 3, 5]) {
      const touches = [{ t, kind: 'touch' }, data.touches[1]];
      const sample = (await techniqueSample(runRow(), JSON.stringify({ ...data, touches, motion })))!;
      expect(liveSpeed(sample.track!, 1)).toBeNull();
      expect(liveCount(sample.track!, 1)).toBe('—');
    }
    const zero = await techniqueSample(runRow({ touchCount: 0 }), JSON.stringify({ ...data, touches: [], motion: [{ t: 1, speed: 11 }] }));
    expect(liveSpeed(zero!.track!, 1)).toBeNull();
    expect(liveCount(zero!.track!, 1)).toBe('0 / 0');
  });
});

const shotRow = (patch = {}) => read({
  sessionId: 'testing_event_technique_finishPass', drillType: 'finishPass', repNumber: 1,
  replayStoragePath: 'player/station-results/testing_event_technique_finishPass/rep/replay.v1.json',
  shotSpeedMps: 18, isGoal: true, shotAccuracyPct: 70, shotScorePct: 66, ...patch,
})!;

async function recordedShot(sourceTakeId: string, contacts: object[] = [{}]) {
  const athlete = sourceTakeId === 'take', t = athlete ? 1 : 2;
  const ball = athlete ? [.25, -1, .125] : [-.5, -2, .25];
  const cross = [athlete ? 2 : -2, 8, 1];
  const times = [t - .03125, t, t + .03125, t + .5];
  const joints = Array.from({ length: 17 }, (_, i) => [i / 16, -2, 1.5]);
  const json = JSON.stringify({
    ...rep, sourceTakeId, drillType: 'finishPass', window: [t - .25, t + .5],
    pose: times.map(time => ({ t: time === t ? time + .000003 : time, joints, segment: 0 })),
    points: times.map(time => ({ t: time, segment: 0, observed: time !== t,
      position: time === t + .5 ? cross : [ball[0], ball[1] + 16 * (time - t), ball[2]] })),
    touches: contacts.map(patch => ({ kind: 'shot', t, ball, side: athlete ? 'right' : 'left', ...patch })),
  });
  const replaySha256 = await replayHash(new TextEncoder().encode(json));
  const marks = { sourceTakeId, replaySha256, goal: [[-4, 8, 0], [4, 8, 0], [4, 8, 2.5], [-4, 8, 2.5]],
    cross, line: t + .5, isGoal: true, shotSpeedMps: athlete ? 18 : 21,
    shotAccuracyPct: athlete ? 70 : 80, shotScorePct: athlete ? 66 : 76 };
  return { json, marks };
}

describe('reviewed shooting', () => {
  type ShotData = Awaited<ReturnType<typeof recordedShot>>;
  const compare = (a: ShotData, b: ShotData) => techniqueSample(shotRow({ replaySha256: a.marks.replaySha256 }), a.json,
    { context: JSON.stringify({ player: a.marks, reference: b.marks }), reference: b.json });

  it('keeps goal, accuracy, and combined score independent and preserves a missing outcome', () => {
    expect(shotRow()).toMatchObject({ drill: 'shooting', speed: 18, isGoal: true, accuracy: 70, shotScore: 66, hit: null });
    expect(shotRow({ isGoal: false, shotAccuracyPct: 0 })).toMatchObject({ isGoal: false, accuracy: 0 });
    expect(shotRow({ isGoal: 1, shotAccuracyPct: 101, shotScorePct: -1, shotSpeedMps: -1 }))
      .toMatchObject({ isGoal: null, accuracy: null, shotScore: null, speed: null });
  });

  it('uses one exact stop at impact, moves the entire reference, and keeps the original field and measurements', async () => {
    const athlete = await recordedShot('take'), ref = await recordedShot('d1');
    const shot = (await compare(athlete, ref))!;
    const a = shot.track!, b = shot.reference!.track;
    expect(shot.strike).toEqual({ t: 1, ball: [.25, -1, .125], side: 'right' });
    expect(shot.reference).toMatchObject({ mirrored: true, strike: { side: 'left', t: 2 },
      metrics: { speed: 21, accuracy: 80 }, shot: ref.marks });
    expect(a).toMatchObject({ shooting: true, gate: athlete.marks.cross, goal: athlete.marks.goal });
    expect(b.goal).toBeUndefined();
    expect(b.gate).toBeNull();
    expect(b.times).toBe(a.times);
    expect(a.times[a.audit]).toBe(1);
    expect(a.times[a.audit+1] - 1).toBeGreaterThan(.01);
    expect(passFrame(a, a.audit).position).toEqual([.25, -1, .125]);
    const ghost = passFrame(b, a.audit);
    expect(ghost.position).toEqual(passFrame(a, a.audit).position);
    for (const track of [a, b]) {
      expect(passFrame(track, a.audit).estimated).toBe(true);
      expect(passFrame(track, a.audit, true).position).toBeNull();
      expect(passFrame(track, a.times.indexOf(1.03125), true).position).not.toBeNull();
    }
    expect(ghost.joints![1]).toEqual([-.375, -1, 1.375]);
    expect(ghost.joints![2]).toEqual([-.3125, -1, 1.375]);
    expect(ghost.joints![15]).toEqual([-1.25, -1, 1.375]);
    expect(passFrame(b, a.times.indexOf(1.03125)).position).toEqual([.25, -.5, .125]);
    const same = await recordedShot('d1', [{ side: 'right', t: 2.015625, ball: [-.5, -1.75, .25] }]);
    const aligned = (await compare(athlete, same))!.reference!;
    expect(aligned.mirrored).toBe(false);
    expect(passFrame(aligned.track, a.audit).position).toEqual(ghost.position);
    expect(passFrame(aligned.track, a.audit).joints![1]).toEqual([.8125, -1.25, 1.375]);
  });

  it('requires one supported strike on each recording, keeping solo controls when evidence is absent', async () => {
    const athlete = await recordedShot('take'), ref = await recordedShot('d1');
    for (const contacts of [[], [{}, {}], [{ kind: 'receive' }], [{ t: 0 }], [{ side: 'unknown' }], [{ ball: null }],
      [{ ball: [0, 0, 0] }], [{ uncertain: true }]]) {
      const solo = await compare(await recordedShot('take', contacts), ref);
      expect(solo?.track?.shooting).toBe(true);
      expect(solo?.strike).toBeUndefined();
      expect(solo?.reference).toBeUndefined();
      expect((await compare(athlete, await recordedShot('d1', contacts)))?.reference).toBeUndefined();
    }
    const plain = await techniqueSample(shotRow(), athlete.json);
    expect(plain?.strike?.t).toBe(1);
    expect(plain?.shot).toBeUndefined();
    expect(plain?.track?.shooting).toBe(true);
    expect((await compare(athlete, { ...ref, json: ref.json + ' ' }))?.reference).toBeUndefined();
    expect((await compare(athlete, { ...ref, marks: { ...ref.marks, line: 3 } }))?.reference).toBeUndefined();
    expect((await compare({ ...athlete, marks: { ...athlete.marks, goal: [] } }, ref))?.reference).toBeUndefined();
  });
});

describe('signed-in event comparisons', () => {
  const pointer = { profileStoragePath: 'player/station-results/event/profile.v1.json', profileGeneration: '7',
    profileSlot: 'P01', profileRepNumber: 10, profileSha256: 'b'.repeat(64) };

  const binding = { rep: 10, slot: 'P01', sourceTakeId: 'take' };

  const passAttempt = { ...binding, drill: 'Pass', ref: 10002, mark: 'Entry ~', anchor: 1.031,
    entry: 1, gateX: -1.25, window: rep.window };
  const passTrial = { rep: 10002, drill: 'Pass', result: 'Reference', clean: true, mark: 'Entry',
    anchor: 2, window: [2, 3], gateX: 1, speed: 15, release: .7,
    touchTimes: [2, 2.25], touchCount: 2,
    pose: [[2, rep.pose[0].joints, 0], [2.3, rep.pose[0].joints, 1]],
    points: [[2, 0, .2, 0, .11, 0], [2.3, 1, .4, 0, .11, 1]] };

  it('pairs an approximate entry visually without changing the player clock, measured comparison or gaps', async () => {
    const row = read(pointer)!;
    const sample = (await techniqueSample(row, replay, undefined, { attempt: passAttempt, trial: passTrial, peers: [] }))!;
    const { ghostPreview, ...playerOnly } = sample;
    expect(playerOnly).toEqual(await techniqueSample(row, replay));
    expect(ghostPreview).toMatchObject({ alignment: 'entry', mirrored: true, track: { gate: null, audit: 1 } });
    const ghost = ghostPreview!.track;
    expect(ghost.times).toBe(sample.track!.times);
    expect(ghost.contactTimes).toEqual([1.031, 1.281]);
    expect(ghost.ball[0]).toMatchObject({ t: 1.031, point: [-.2, 0, .11] });
    expect(ghost.pose[0].joints[1]).toEqual([-.2, 2, 1]);
    expect(ghost.ball[1]).toMatchObject({ segment: 1, observed: false, gap: true });
    expect(passFrame(ghost, 2)).toMatchObject({ joints: null, position: null });
    const edge = await techniqueSample(read({ ...pointer, gateCrossingXM: undefined })!, replay, undefined,
      { attempt: { ...passAttempt, mark: '~Entry' }, trial: passTrial, peers: [] });
    expect(edge?.ghostPreview?.mirrored).toBe(false);
  });

  it('uses release timing only when the player and trial both have the marked touch', async () => {
    const get = (touches: object[], strike = 2.25) => techniqueSample(read(pointer)!, JSON.stringify({ ...rep, touches }),
      undefined, { peers: [], attempt: { ...passAttempt, mark: '~Strike', releaseSync: true, anchor: 1.031 },
        trial: { ...passTrial, strike, pose: [[2, rep.pose[0].joints, 0], [2.25, rep.pose[0].joints, 0]] } });
    const touches = [{ t: 1.03, kind: 'pass' }];
    const sample = (await get(touches))!;
    expect(sample.reference).toBeUndefined();
    expect(sample.ghostPreview).toMatchObject({ alignment: 'timing', mirrored: false });
    expect(sample.ghostPreview?.track.pose[1].t).toBeCloseTo(1.031);
    expect((await get([]))?.ghostPreview).toBeUndefined();
    expect((await get(touches, 2.5))?.ghostPreview).toBeUndefined();
  });

  it('keeps a distinct first control and entry anchor as timing only when the recording supports both', async () => {
    const get = (entry: number) => techniqueSample(read(pointer)!, replay, undefined, {
      peers: [], attempt: { ...passAttempt, mark: 'Entry', entry, anchor: 1.083 }, trial: passTrial });
    const sample = (await get(1))!;
    expect(sample.reference).toBeUndefined();
    expect(sample.ghostPreview).toMatchObject({ alignment: 'timing', mirrored: false });
    expect(sample.ghostPreview?.track.pose[0].t).toBeCloseTo(1.083);
    expect((await get(1.04))?.ghostPreview).toBeUndefined();
    expect((await get(.9))?.ghostPreview).toBeUndefined();
  });

  it('protects only ordered, in-window contacts from display smoothing on each track', async () => {
    const touches = [{ t: .9, kind: 'touch' }, { t: 1, kind: 'receive' }, { t: 1.1, kind: 'plant' },
      { t: 1.2, kind: 'touch', uncertain: true }, { t: 1.3, kind: 'pass' }, { t: 1.6, kind: 'touch' }];
    const get = (list: object[]) => techniqueSample(read(pointer)!, JSON.stringify({ ...rep, touches: list }), undefined,
      { attempt: passAttempt, trial: { ...passTrial, touchCount: 3 }, peers: [] });
    const sample = (await get(touches))!;
    expect(sample.track?.contactTimes).toEqual([1, 1.3]);
    expect(sample.ghostPreview?.track.contactTimes).toBeUndefined();
    expect((await get(touches.reverse()))?.track?.contactTimes).toBeUndefined();
  });

  it('does not use the visual path to bypass binding, track, timing or sync checks', async () => {
    const get = (patch = {}, trial = {}) => techniqueSample(read(pointer)!, replay, undefined, {
      peers: [], attempt: { ...passAttempt, ...patch }, trial: { ...passTrial, ...trial } });
    for (const patch of [{ slot: 'P99' }, { rep: 11 }, { ref: null }, { ref: 10018 }, { sourceTakeId: 'other' },
      { drill: 'Dribble' }, { gateX: 1.25 }, { weak: true }, { releaseSync: true }, { noSync: true },
      { anchor: NaN }, { anchor: 20 }, { mark: 'Unknown' }, { window: [1, 3] }]) {
      expect((await get(patch))?.ghostPreview).toBeUndefined();
    }
    expect((await get({ anchor: 1.4 }))?.ghostPreview).toBeUndefined();
    for (const patch of [{ rep: 10010 }, { sourceTakeId: 'take' }, { slot: 'P02' }, { drill: 'Shot' },
      { result: 'Unclear' }, { clean: false }, { anchor: 1 }, { noSync: true }, { weak: true },
      { pose: [[2, [[]], 0]] }, { points: [] }, { window: [2, 1] }]) {
      expect((await get({}, patch))?.ghostPreview).toBeUndefined();
    }
  });

  it('keeps a clipped dribble visible without supplying missing direction, lap or touch measurements', async () => {
    const data = run(1, 'take', 2.5).data;
    const clipped = JSON.stringify({ ...data, pose: data.pose.map(p => ({ ...p, t: p.t + .25 })) });
    const attempt = { ...binding, drill: 'Dribble', ref: 10010, mark: 'Entry ~', anchor: 1,
      window: data.window, result: 'Cut short', lap: null, outerX: null };
    const trial = { ...passTrial, drill: 'Dribble', rep: 10010, outerX: -1 };
    const get = (patch = {}) => techniqueSample(runRow(pointer), clipped, undefined, {
      peers: [], attempt: { ...attempt, ...patch }, trial });
    const sample = (await get())!;
    expect(sample.ghostPreview).toMatchObject({ alignment: 'start', mirrored: false });
    expect(sample.ghostPreview?.track.run).toBeUndefined();
    expect(sample.ghostPreview?.track.ball).toHaveLength(1);
    expect((await get({ mark: '~Entry' }))?.ghostPreview?.alignment).toBe('start');
    expect(sample.metrics.time).toBeUndefined();
    expect(sample.reference).toBeUndefined();
    expect(passFrame(sample.track!, 0).joints).toBeNull();
    expect((await get({ standing: true }))?.ghostPreview).toBeUndefined();
    expect((await get({ side: -1, outerX: 1 }))?.ghostPreview).toBeUndefined();
    expect((await get({ lap: 2 }))?.ghostPreview).toBeUndefined();
  });

  it('uses one corroborated impact for a visual shot comparison without inventing a measured strike', async () => {
    const athlete = await recordedShot('take', [{ kind: 'strike', side: undefined }]);
    const attempt = { ...binding, drill: 'Shot', ref: 10018, window: [.75, 1.5], strikeLeg: 'right',
      mark: 'Ball + strike', inferred: true, anchor: 1 };
    const trial = { ...passTrial, drill: 'Shot', rep: 10018, mark: 'Strike', window: [1.75, 2.5], touchCount: 1,
      strikeLeg: 'left', touchTimes: [2] };
    const get = (json = athlete.json, changes = {}, patch = {}) => techniqueSample(shotRow(pointer), json, undefined,
      { peers: [], attempt: { ...attempt, ...changes }, trial: { ...trial, ...patch } });
    const sample = (await get())!;
    expect(sample.ghostPreview).toMatchObject({ alignment: 'strike', mirrored: true });
    expect(sample.strike).toBeUndefined();
    expect(sample.reference).toBeUndefined();
    const ghost = sample.ghostPreview!.track;
    expect(ghost.contactTimes).toEqual([1]);
    expect(sample.track?.contactTimes).toEqual([1]);
    expect(ghost.ball[0]).toMatchObject({ t: 1, point: [.25, -1, .125] });
    expect(ghost.pose[0].joints[1][0]).toBeCloseTo(.25);
    for (const contacts of [[], [{ side: 'left' }], [{}, {}]]) {
      expect((await get((await recordedShot('take', contacts)).json))?.ghostPreview).toBeUndefined();
    }
    for (const changes of [{ uncertain: true }, { ball: [2, 3, 4] }, { ball: undefined }]) {
      const soft = (await get((await recordedShot('take', [changes])).json))!;
      expect(soft.reference).toBeUndefined();
      expect(soft.ghostPreview).toMatchObject({ alignment: 'timing', mirrored: false });
      expect(soft.ghostPreview?.track.ball[0].point).toEqual([.2, 0, .11]);
    }
    expect((await get(undefined, { mark: 'Ball + strike ~' }))?.ghostPreview?.alignment).toBe('timing');
    expect((await get(undefined, { strikeLeg: null }))?.ghostPreview?.alignment).toBe('timing');
    expect((await get(undefined, { anchor: 1.2 }))?.ghostPreview).toBeUndefined();
    expect((await get(undefined, {}, { touchTimes: [2.4] }))?.ghostPreview).toBeUndefined();
  });

  it('accepts only confirmed start types for a measured course', () => {
    expect(runRow({ dribbleStart: 'standing' }).dribbleStart).toBeUndefined();
    expect(runRow({ courseTimeS: 3, dribbleStart: 'unsupported' }).dribbleStart).toBeUndefined();
    for (const dribbleStart of ['standing', 'fed']) expect(runRow({ courseTimeS: 3, dribbleStart }).dribbleStart).toBe(dribbleStart);
    expect(read({ dribbleStart: 'fed', courseTimeS: 3 })?.dribbleStart).toBeUndefined();
  });

  it('keeps compatible runs on their own clocks and excludes standing starts', async () => {
    const player = run(1, 'take', 2.5).data, ghost = run(2, 'trial', 3).data;
    const attempt = { ...binding, mark: 'Entry', entry: 1, lap: 3, outerX: 1, window: player.window,
      finish: 4, middleSplit: 1, turnSplit: 2 };
    const trial = { ...attempt, rep: 10010, entry: 2, lap: 2.75, outerX: -1, window: ghost.window,
      finish: 4.75, stats: [90, 3], touchTimes: [2.5, 4], touchCount: 2,
      pose: ghost.pose.map(p => [p.t, p.joints, p.segment]),
      points: ghost.points.map(p => [p.t, p.segment, ...p.position, 0]) };
    const get = (dribbleStart: string, changes = {}) => techniqueSample(runRow({ ...pointer, dribbleStart, courseTimeS: 3 }),
      JSON.stringify(player), undefined, { peers: [], attempt, trial: { ...trial, ...changes } });
    const sample = (await get('fed'))!;
    expect(sample.ghostPreview).toBeUndefined();
    expect(sample.reference).toMatchObject({ mirrored: true, metrics: { speed: 3, time: 2.75 },
      lap: { start: 1, finish: 3.75, touches: [1.5, 3] } });
    expect(sample.lap?.finish).toBe(4);
    expect((await get('fed', { touchCount: 3 }))?.reference?.track.run?.touches).toBeUndefined();
    expect((await get('fed', { side: 1 }))?.reference).toBeUndefined();
    expect((await get('standing'))?.reference).toBeUndefined();
    expect((await get('fed', { mark: 'First motion' }))?.reference).toBeUndefined();
  });

  it('aligns the approved shot trial at the tracked strike and rejects a conflicting foot', async () => {
    const athlete = await recordedShot('take'), reference = await recordedShot('trial');
    const attempt = { ...binding, window: [.75, 1.5], strikeLeg: 'right', anchor: 1 };
    const trial = { rep: 10018, window: [1.75, 2.5], strikeLeg: 'left', anchor: 2, touchTimes: [2],
      pose: [[2, rep.pose[0].joints, 0]], points: [[2, 0, -.5, -2, .25, 1]],
      goal: reference.marks.goal, cross: reference.marks.cross, result: 'Goal', speed: 21, accuracy: 80, rating: 76 };
    const get = (patch = {}, ref = {}) => techniqueSample(shotRow(pointer), athlete.json, undefined, {
      peers: [], attempt: { ...attempt, ...patch }, trial: { ...trial, ...ref } });
    const sample = (await get())!;
    expect(sample.reference).toMatchObject({ mirrored: true, metrics: { speed: 21, accuracy: 80 }, shot: { isGoal: true } });
    expect(sample.ghostPreview).toBeUndefined();
    expect(passFrame(sample.reference!.track, sample.track!.audit).position).toEqual(sample.strike?.ball);
    expect((await get({ strikeLeg: 'left' }))?.reference).toBeUndefined();
    expect((await get({}, { points: [] }))?.reference).toBeUndefined();
    expect((await get({}, { inferred: true }))?.reference).toBeUndefined();
  });
});
