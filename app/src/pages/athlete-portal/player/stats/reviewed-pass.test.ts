import { describe, expect, it } from 'vitest';
import { passFrame } from './pass-scene';
import { passRow, passSample, replayHash } from './reviewed-pass';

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
const read = (changes = {}) => passRow('player', 'rep', { ...summary, ...changes });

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

describe('reviewed pass replay', () => {
  it('uses the source timestamps and leaves tracking gaps blank without inferring contact or entry', async () => {
    const solo = await passSample(read()!, replay);
    expect(solo?.track?.times).toEqual([1, 1.031, 1.083, 1.5]);
    expect(solo?.metrics.time).toBeUndefined();
    expect(solo?.manual).toBeUndefined();
    expect(solo?.reference).toBeUndefined();
    expect(passFrame(solo!.track!, 1).position).toBeNull();
    expect(passFrame(solo!.track!, 2).position).toEqual([.4, 2, .11]);
  });

  it('aligns just the entry, mirrors D1 joints and ball, and includes both gate frames', async () => {
    const sample = (await passSample(read()!, replay, await review()))!;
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
    const same = await passSample(read()!, replay, await review({ ...d1, gateCrossingXM: -1, gate: 2.4, strike: 2.3 }));
    expect(same?.reference?.mirrored).toBe(false);
    expect(same?.track?.times.at(-1)).toBe(player.gate);
  });

  it('rejects wrong takes or corrupt tracks and falls back to solo when only D1 is invalid', async () => {
    for (const patch of [
      { sourceTakeId: 'different' }, { window: [2, 1] }, { pose: [null] }, { points: [...rep.points].reverse() },
      { pose: [{ ...rep.pose[0], joints: [[0, 0, 0]] }] }, { points: [{ ...rep.points[0], segment: -1 }] },
    ]) expect(await passSample(read()!, JSON.stringify({ ...rep, ...patch }))).toBeNull();
    const valid = await review();
    const damaged = await passSample(read()!, replay, { ...valid, reference: valid.reference + ' ' });
    expect(damaged?.manual).toBe('0.50–0.58');
    expect(damaged?.reference).toBeUndefined();
    const wrong = await passSample(read()!, replay, { ...valid, context: valid.context.replace('"d1"', '"other"') });
    expect(wrong?.reference).toBeUndefined();
    const unrelated = await passSample(read()!, replay, { ...valid, context: valid.context.replace('"take"', '"other"') });
    expect(unrelated?.manual).toBeUndefined();
    expect(unrelated?.reference).toBeUndefined();
  });
});
