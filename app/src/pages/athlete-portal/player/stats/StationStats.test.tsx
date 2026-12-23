import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { stationRep, type StationRep } from './station-results';
import { checkedReplay, displayedReplay, localTrial, postureStage, representativePosture, stationReplay, trialShadow, withTrialSpeed } from './station-replay';
import { linkedEvent, profileMatches, profileMetadata } from './technique-profile';
import { frameSource, reviewedAttempt } from './TechniqueProfile';
import template from './Viewer.html?raw';
import StationPosture from './StationPosture';
import { loadStationResults, StationPicker } from './StationStats';

function fixture(drillType = 'receivePass', extra: Record<string, unknown> = {}) {
  const stationType = drillType.startsWith('BM-') ? 'ballMastery' : 'technique';
  const sessionId = 'testing_event_' + stationType + '_' + drillType;
  return {
    stationSchemaVersion: 1, stationType, stationId: stationType, testingEventId: 'event', sessionId, drillType,
    playerDocId: 'demo', sourceTakeId: 'take', reviewStatus: 'reviewed', resultsValid: true, processingStatus: 'completed',
    algorithmVersion: stationType === 'technique' ? 'technique-v1' : 'mastery-v1',
    repNumber: 1, recordedAt: { seconds: 1800000000 }, replaySha256: 'a'.repeat(64),
    replayStoragePath: 'demo/station-results/' + sessionId + '/attempt/replay.v1.json',
    ...extra,
  };
}

const row = (drill: string, patch: Record<string, unknown> = {}) =>
  stationRep('demo', 'attempt', fixture(drill, patch))!;
const text = (rows: StationRep[], athleticResults = false) => renderToStaticMarkup(
  <StationPicker rows={rows} athleticResults={athleticResults}>Original report</StationPicker>,
);
const values = (rep: StationRep) => rep.main.map(metric => metric.value);

describe('Stats stations', () => {
  it('preserves the report when there are no stations or an existing performance result', () => {
    expect(text([])).toBe('Original report');
    const html = text([row('receivePass'), row('BM-003')], true);
    for (const label of ['Technique', 'Ball Mastery', 'Athletic Performance', 'Original report']) expect(html).toContain(label);
    expect(html).not.toContain('Touch to pass');
  });

  it('groups a testing event across canonical drill sessions and puts the three pass numbers first', () => {
    const passing = row('receivePass', { firstTouchToPassS: .64, passSpeedMps: 9.2, passAccuracyPct: 100,
      gateHit: true, gateCrossingXM: -1.25, touchAnkleDeg: -12, medianTouchDistanceCm: 32 });
    expect(values(passing)).toEqual(['0.64 s', '9.2 m/s', '100%']);
    const html = text([passing, row('receiveTurn'), row('finishPass')]);
    expect(html).toContain('Dribbling');
    expect(html).toContain('Shooting');
    expect(html).not.toContain('>Session<');
    expect(html).toMatch(/Touch to pass.*Pass speed.*Pass accuracy.*<details.*More details.*Median touch distance.*-12.0°/);
    expect(html).not.toContain('Ball Mastery');
    expect(values(row('receivePass', { gateHit: false, passAccuracyPct: 0, gateCrossingXM: 2 }))[2]).toBe('0%');
    expect(values(row('receivePass', { gateCrossingXM: .86, gateHit: false, passAccuracyPct: 18.8 }))[2]).toBe('Ungraded');
    expect(values(row('receivePass', { gateHit: false, gateCrossingXM: 1.75, passAccuracyPct: 35 }))[2]).toBe('Ungraded');
    expect(values(row('receivePass', { gateHit: false, gateCrossingXM: 1.75, passAccuracyPct: 10 }))[2]).toBe('10%');
  });

  it('omits unsupported efficiency, rejects invalid numbers, and preserves mastered units and shot outcomes', () => {
    const lap = { dribbleSpeedMps: 3.1, touchCount: 8, courseTimeS: 7.89 };
    expect(values(row('receiveTurn', { ...lap, pathEfficiencyPct: 86 }))).toEqual(['3.1 m/s', '8', '86%', '7.89 s']);
    for (const patch of [{}, { pathEfficiencyPct: null }, { pathEfficiencyPct: 0 }, { pathEfficiencyPct: 103 },
      { pathEfficiencyPct: 90, courseTimeS: undefined }]) {
      expect(text([row('receiveTurn', { ...lap, ...patch })])).not.toContain('Path efficiency');
    }
    expect(values(row('receiveTurn', { dribbleSpeedMps: Infinity, touchCount: 1.5, courseTimeS: -1 }))).toEqual(['—', '—', '—']);
    expect(values(row('finishPass', { shotSpeedMps: 19.6, isGoal: false }))).toEqual(['19.6 m/s', 'Miss']);
    const mastery = row('BM-003', { masteryUnit: 'rolls', masteryCount: 22, masteryDurationS: 20, masteryRatePerS: 1.1 });
    expect(text([mastery])).toMatch(/BM-003.*rolls.*22.*20.00 s.*1.10\/s/);
    expect(mastery.replay).toBeNull();
  });

  it('rejects mismatched owners, unknown drills, unreviewed rows and noncanonical paths', async () => {
    for (const patch of [{ stationSchemaVersion: 2 }, { playerDocId: 'someoneElse' }, { resultsValid: false },
      { stationType: 'ballMastery' }, { reviewStatus: 'pending' }, { processingStatus: 'failed' },
      { resultStatus: { duplicate: true } }, { algorithmVersion: 'future' }, { sessionId: '../other' }, { drillType: 'other' }]) {
      expect(stationRep('demo', 'attempt', fixture('receivePass', patch))).toBeNull();
    }
    expect(row('receivePass', { replayStoragePath: 'someoneElse/clip' }).replay).toBeNull();
    expect(row('receivePass', { replaySha256: null }).replay).toBeNull();
    expect(await loadStationResults('doc/other')).toEqual([]);
  });

  it('scopes the server query to this player and filters out invalid attempts', async () => {
    const { db } = await import('../../../../lib/firebase');
    const get = vi.fn().mockResolvedValue({ docs: [
      { id: 'attempt', data: () => fixture() }, { id: 'other', data: () => fixture('receivePass', { playerDocId: 'other' }) },
    ] });
    const where = vi.fn().mockReturnValue({ get });
    const reps = vi.fn().mockReturnValue({ where });
    const doc = vi.fn().mockReturnValue({ collection: reps });
    const root = vi.spyOn(db, 'collection').mockReturnValue({ doc } as unknown as ReturnType<typeof db.collection>);
    try {
      expect(await loadStationResults('demo')).toEqual([row('receivePass')]);
      expect(root).toHaveBeenCalledWith('players');
      expect(doc).toHaveBeenCalledWith('demo');
      expect(reps).toHaveBeenCalledWith('reps');
      expect(where).toHaveBeenCalledWith('stationType', 'in', ['technique', 'ballMastery']);
      expect(get).toHaveBeenCalledWith({ source: 'server' });
    } finally { root.mockRestore(); }
  });
});

describe('Technique station playback', () => {
  const rep = row('receiveTurn');
  const joints = Array.from({ length: 17 }, (_, index) => [index / 10, 0, 1]);
  const data = {
    schemaVersion: 1, sourceTakeId: 'take', drillType: rep.drill, window: [1, 2],
    pose: [{ t: 1, joints, segment: 0 }, { t: 2, joints, segment: 1 }],
    points: [{ t: 1, position: [0, 0, .11], observed: true }, { t: 1.5, position: [1, 0, .11], observed: false }],
    motion: [{ t: 1, speed: 2.75 }], touches: [{ t: 1, distanceCm: 28 }, { t: 2 }], phases: [],
  };
  it('maps the 17 landmarks, shows live speed, and leaves ball and body gaps blank', () => {
    const result = stationReplay(data, rep)!;
    const s = result.replay!.sequence;
    expect(s.frames[0][11]).toEqual([.1, -.8]);
    expect(s.frames[0][32]).toEqual([1.6, -.8]);
    expect(s.frames[30].every(point => point === null)).toBe(true);
    expect(s.ball![0]).toBeTruthy();
    expect(s.ball![30]).toBeTruthy();
    expect(s.ball![20]).toBeNull();
    expect(displayedReplay(result, true)?.sequence.ball?.[30]).toBeNull();
    expect(displayedReplay(result, true)?.sequence.ball?.[0]).toBeTruthy();
    expect(s.phases?.map(phase => phase.title)).toEqual(['2.8 m/s', 'Speed unavailable']);
    const trial = localTrial({ ...data, approvedTrial: true, sourceTakeId: 'trial', motion: [{ t: 1, speed: 3.4 }] }, rep)!;
    const comparison = withTrialSpeed(result.replay!, trialShadow(result, trial, false)!);
    expect(comparison.sequence.phases?.[0].title).toBe('2.8 m/s · Trial 3.4 m/s');
    expect(result.distances).toEqual(['28.0 cm', '—']);
  });
  it('requires explicit local approval and aligns shot pose and ball without changing the source', () => {
    const shot = row('finishPass');
    const player = stationReplay({ ...data, drillType: shot.drill, touches: [{ t: 1.25, kind: 'strike', side: 'left', ball: [2, 0, 0] }] }, shot)!;
    const fixture = { ...data, drillType: shot.drill, approvedTrial: true, sourceTakeId: 'trial',
      touches: [{ t: 1.5, kind: 'shot', side: 'right', ball: [1, 0, 0] }] };
    expect(localTrial({ ...fixture, approvedTrial: false }, shot)).toBeNull();
    expect(localTrial(fixture, rep)).toBeNull();
    expect(trialShadow(player, localTrial({ ...fixture, touches: [] }, shot)!, false)).toBeNull();
    const trial = localTrial(fixture, shot)!;
    const shadow = trialShadow(player, trial, false)!;
    expect(shadow.frameFor(15)).toBe(30);
    expect(shadow.frameFor(60)).toBeNull();
    expect(shadow.sequence.frames[0][0]?.[0]).toBe(3);
    expect(shadow.sequence.ball![30]?.x).toBe(2);
    expect(trial.replay?.sequence.ball![30]?.x).toBe(1);
  });

  it('validates replay identity, duration and the downloaded bytes', async () => {
    for (const patch of [{ schemaVersion: 2 }, { sourceTakeId: 'other' }, { drillType: 'finishPass' },
      { window: [3, 1] }, { window: [0, 1e9] }, { motion: null }]) expect(stationReplay({ ...data, ...patch }, rep)).toBeNull();
    const bytes = new TextEncoder().encode(JSON.stringify(data)).buffer;
    const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
    expect(await checkedReplay(bytes, rep)).toBeNull();
    expect((await checkedReplay(bytes, { ...rep, replay: { path: rep.replay!.path, sha256 } }))?.replay).toBeTruthy();
  });
});

describe('Representative posture', () => {
  const joints = Array.from({ length: 17 }, (_, i) => [(i % 2 ? -1 : 1) * Math.ceil(i / 2) / 10, 0, 1]);
  const left = { kind: 'touch', frame: 12, t: 1, side: 'left', legLength: .8, joints, angles: [4, 24, 35, null, 30, 42] };
  const right = { ...left, frame: 24, side: 'right', legLength: .5, ball: [.3, 0, .1], angles: [-3, 20, 33, null, 30, 42] };
  const span = [0, 3];
  it('takes the nearest complete real frame across active legs and separates phases', () => {
    const samples = [left, right, { ...left, frame: 36, angles: [12, 28, 42, null, 30, 42] },
      { ...left, frame: 48, angles: [null, 4, null, 24, null, 35] }, { ...right, kind: 'plant' }, { ...left, t: 4 }];
    const selected = representativePosture(samples, 'touch', span)!;
    expect(selected).toMatchObject({ count: 3, frame: 12, side: 'left', angles: [4, 24, 35] });
    expect(selected.joints).toBe(joints);
    expect(representativePosture(samples, 'plant', span)).toMatchObject({ count: 1, side: 'right', angles: [-3, 20, 33] });
    expect(representativePosture([{ ...left, legLength: 0 }], 'touch', span)).toBeNull();
    expect(renderToStaticMarkup(<StationPosture samples={{ touch: null, plant: null }} />)).toBe('');
  });
  it('limits the selector to matching phases for each technical drill', () => {
    const phases = ['touch', 'plant', 'receive', 'pass', 'shot'].map(kind => ({ ...left, kind }));
    for (const [drill, expected] of [['receivePass', ['receive', 'pass', 'plant']],
      ['receiveTurn', ['touch', 'plant']], ['finishPass', ['shot', 'plant']]] as const) {
      const raw = { schemaVersion: 1, sourceTakeId: 'take', drillType: drill, window: span, motion: [], points: [], touches: [], pose: [], phases };
      const { posture } = stationReplay(raw, row(drill))!;
      expect(Object.keys(posture)).toEqual(expected);
      expect(Object.values(posture).every(p => p?.count === 1)).toBe(true);
    }
  });
  it('aligns the active hip, scales the leg and mirrors only the local reference', () => {
    const a = representativePosture([left], 'touch', span)!;
    const b = representativePosture([right], 'touch', span)!;
    const { replay, shadow } = postureStage(a, b);
    expect(shadow!.sequence.frames[0][23]).toEqual(replay.sequence.frames[0][23]);
    expect(shadow!.sequence.frames[0][25]![0]).toBeCloseTo(-.4);
    expect(shadow!.sequence.ball![0]!.x).toBeCloseTo(-.24);
    expect(b.joints[10][0]).toBe(.5);
    const html = renderToStaticMarkup(<StationPosture samples={{ touch: a, plant: null }} reference={{ touch: b, plant: null }} />);
    expect(html).toMatch(/Single sample.*left leg.*Single sample.*right leg/);
    expect(html).toContain('+7.0°');
    expect(html).not.toContain('>Plant<');
  });
});

describe('Private camera recording', () => {
  const videoStoragePath = 'demo/station-results/testing_event_technique_receivePass/attempt/video.mov';
  const videoGeneration = '1234567890123456789';
  const rep = row('receivePass', { videoStoragePath, videoGeneration, passSpeedMps: 9 });
  const metadata = { fullPath: videoStoragePath, generation: videoGeneration, size: 512, contentType: 'video/quicktime',
    customMetadata: { sourceTakeId: 'take', posetekLocalProcessed: 'true' } };
  it('requires a canonical path and generation for Technique and Ball Mastery', () => {
    expect(rep.video?.mime).toBe('video/quicktime');
    const html = text([rep]);
    expect(html).toMatch(/Camera.*<video controls.*camera recording.*Touch to pass.*Pass speed.*Pass accuracy/);
    expect(html).not.toContain(videoStoragePath);
    expect(row('BM-003', { videoGeneration, videoStoragePath: 'demo/station-results/testing_event_ballMastery_BM-003/attempt/video.mp4' }).video?.mime).toBe('video/mp4');
    for (const path of ['other/video.mov', 'https://example.com/movie.mov', videoStoragePath + '?token=foo', videoStoragePath + '/../video.mov']) {
      expect(row('receivePass', { videoGeneration, videoStoragePath: path }).video).toBeNull();
    }
    for (const generation of ['0', '1.5', 5, null]) expect(row('receivePass', { videoGeneration: generation, videoStoragePath }).video).toBeNull();
  });
  it('withholds changed, oversized, unprocessed and mismatched clips', async () => {
    const { matchesRecording } = await import('./StationCamera');
    expect(matchesRecording(rep, metadata)).toBe(true);
    for (const patch of [{ size: 0 }, { size: 512 * 1024 * 1024 + 1 }, { generation: '123' }, { contentType: 'video/mp4' },
      { fullPath: 'other' }, { customMetadata: { sourceTakeId: 'take' } }, { customMetadata: { sourceTakeId: 'other', posetekLocalProcessed: 'true' } }]) {
      expect(matchesRecording(rep, { ...metadata, ...patch })).toBe(false);
    }
  });
});

describe('Private Technique profile', () => {
  const fields = {
    profileStoragePath: 'demo/station-results/event/profile.v1.json', profileGeneration: '321',
    profileSha256: 'a'.repeat(64), profileSlot: 'P26', profileRepNumber: 3,
  };
  const rows = [row('receivePass', fields)];
  const pointer = rows[0].profile!;
  const athlete = { slot: 'P26', name: 'Sample player', ids: [3], group: 'U14' };
  const attempt = { rep: 3, drill: 'Pass', ref: 10002, slot: 'P26', sourceTakeId: 'take', noSync: true, weak: true };
  const trials = [{ rep: 10002, drill: 'Pass' }, { rep: 10010, drill: 'Dribble', route: { score: 91 } },
    { rep: 10018, drill: 'Shot' }];
  const data = { format: 'technique-review-v1', roster: [athlete], reps: [attempt, ...trials], phases: [{ n: 3 }], cameraFiles: [] };

  it('resolves only an existing slot and verifies the selected player, event, version and size', () => {
    expect(linkedEvent(rows, '#P26')).toBe('event');
    for (const hash of ['#P27', '#P26/other', '#demo', '#event']) expect(linkedEvent(rows, hash)).toBeNull();
    for (const invalid of [{ profileStoragePath: 'other/station-results/event/profile.v1.json' },
      { profileGeneration: '0' }, { profileSha256: '123' }, { profileSlot: 'P26/other' }, { profileRepNumber: 0 }]) {
      expect(row('receivePass', { ...fields, ...invalid }).profile).toBeNull();
    }
    expect(row('BM-003', fields).profile).toBeNull();
    const customMetadata = { posetekLocalProcessed: 'true', playerDocId: 'demo', testingEventId: 'event',
      profileSlot: 'P26', profileSha256: fields.profileSha256 };
    const meta = { fullPath: fields.profileStoragePath, generation: '321', size: 124, contentType: 'application/json', customMetadata };
    expect(profileMetadata(pointer, meta)).toBe(true);
    for (const invalid of [{ generation: '322' }, { size: 16 * 1024 * 1024 + 1 }, { contentType: 'text/html' },
      { customMetadata: { ...customMetadata, playerDocId: 'other' } }, { customMetadata: { ...customMetadata, testingEventId: 'other' } },
      { customMetadata: { ...customMetadata, profileSha256: 'b'.repeat(64) } }]) {
      expect(profileMetadata(pointer, { ...meta, ...invalid })).toBe(false);
    }
  });

  it('keeps weak attempts and joins exactly one reviewed roster and the three approved trial drills', () => {
    expect(profileMatches(data, pointer, rows)).toBe(true);
    const peerMedians = { all: { pass: [80, 8] }, band: { pass: [76, 3] } };
    expect(profileMatches({ ...data, reps: [{ ...attempt, peerMedians }, ...trials] }, pointer, rows)).toBe(true);
    expect(profileMatches({ ...data, peerMedians }, pointer, rows)).toBe(false);
    expect(profileMatches(data, pointer, [...rows, ...rows])).toBe(false);
    for (const invalid of [{ roster: [athlete, athlete] }, { roster: [{ ...athlete, ids: [2] }] }, { cameraFiles: ['clip'] },
      { phases: [{ n: 14 }] }, { reps: [attempt, ...trials.slice(1)] }, { reps: [attempt, ...trials, attempt] },
      { reps: [attempt, { ...trials[0], name: 'Other' }, ...trials.slice(1)] }]) {
      expect(profileMatches({ ...data, ...invalid }, pointer, rows)).toBe(false);
    }
    for (const invalid of [{ sourceTakeId: 'another' }, { slot: 'P27' }, { ref: 10018 }, { drill: 'Shot' }]) {
      expect(profileMatches({ ...data, reps: [{ ...attempt, ...invalid }, ...trials] }, pointer, rows)).toBe(false);
    }
  });

  it('matches the selected replay to details only within this reviewed profile', () => {
    const shot = row('finishPass', { ...fields, profileRepNumber: 6, repNumber: 2 });
    const all = [...rows, shot];
    expect(reviewedAttempt(all, pointer, 6)).toBe(shot);
    for (const value of [undefined, null, '6', 10018, 3.1]) expect(reviewedAttempt(all, pointer, value)).toBeUndefined();
    for (const change of [{ player: 'other' }, { event: 'other' }, { generation: '999' }, { path: 'other' }]) {
      expect(reviewedAttempt(all, { ...pointer, ...change }, 6)).toBeUndefined();
    }
  });

  it('isolates the reviewed viewer and keeps the camera and details separately accessible', () => {
    const html = text(rows);
    expect(html).toContain('Rep details');
    expect(html).not.toContain('and camera');
    const video = { path: 'private', generation: '1', mime: 'video/mp4' as const };
    expect(text([{ ...rows[0], video }])).toContain('Rep details and camera');
    expect(html).toContain('sandbox="allow-scripts allow-modals"');
    expect(html).not.toContain('allow-same-origin');
    expect(template).not.toContain('id="review-data"');
    const source = frameSource(template, 'testnonce');
    expect(source).toContain("script-src 'nonce-testnonce'");
    expect(source).toContain('new MessageChannel()');
    expect(source).not.toContain(athlete.name);
  });
});
