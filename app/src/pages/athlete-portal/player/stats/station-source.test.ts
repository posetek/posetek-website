import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { techniqueRow, replayHash, type TechniqueRow } from './reviewed-technique';
import { loadAttempt, stationSource } from './station-source';
import { loadTrialComparisons, type TrialComparison } from './trial-comparison';
import { profileForAttempt } from './peer-medians';

const sdk = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'staff', isAnonymous: false } },
  watch: vi.fn(), collection: vi.fn(), where: vi.fn(), read: vi.fn(), metadata: vi.fn(), blob: vi.fn(),
}));
vi.mock('firebase/app', () => ({ getApp: () => ({ options: { storageBucket: 'test-bucket' } }) }));
vi.mock('firebase/auth', () => ({ getAuth: () => sdk.auth, onAuthStateChanged: sdk.watch }));
vi.mock('firebase/firestore', () => ({ getFirestore: () => ({}), collection: sdk.collection, doc: vi.fn(),
  where: sdk.where, query: vi.fn(), onSnapshot: sdk.read }));
vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: (_: unknown, name: string) => async (request: { repId: string; stationAsset: string }) => {
    expect(name).toBe('getAthleteRepMedia');
    const expected = request.stationAsset === 'profile' ? profilePath : folder +
      (request.stationAsset === 'replay' ? 'replay.v1.json' : 'video.mp4');
    const meta = await sdk.metadata(expected, request);
    return { data: { url: signed(expected, meta.generation), ...meta } };
  },
}));

function signed(path: string, generation: string) {
  return 'https://storage.googleapis.com/test-bucket/' + path +
    '?X-Goog-Signature=synthetic&X-Goog-Expires=60&generation=' + generation;
}

afterEach(() => vi.unstubAllGlobals());

const folder = 'player/station-results/testing_session_technique_receivePass/rep/';
const record = {
  stationSchemaVersion: 1, stationId: 'technique', stationType: 'technique', algorithmVersion: 'technique-v1',
  sourceTakeId: 'take', testingEventId: 'session', playerDocId: 'player', sessionId: 'testing_session_technique_receivePass',
  drillType: 'receivePass', repNumber: 1, recordedAt: { toMillis: () => 42 }, resultsValid: true, passSpeedMps: 10,
  reviewStatus: 'reviewed', processingStatus: 'completed', videoStoragePath: folder + 'video.mp4', videoGeneration: '2',
};
const row = techniqueRow('player', 'rep', record)!;
const video = { fullPath: record.videoStoragePath, generation: '2', contentType: 'video/mp4', size: 2,
  customMetadata: { posetekLocalProcessed: 'true', sourceTakeId: 'take' } };

beforeEach(() => {
  vi.resetAllMocks();
  sdk.auth.currentUser = { uid: 'staff', isAnonymous: false };
  sdk.blob.mockResolvedValue(new Blob(['{}']));
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
    const path = new URL(url).pathname.slice('/test-bucket/'.length);
    const body = await sdk.blob(path);
    return new Response(body, { headers: {
      'content-type': path.endsWith('mp4') ? 'video/mp4' : 'application/json',
      'content-length': String(body.size),
    } });
  }));
});

function readResults(source = stationSource('player')) {
  return new Promise<TechniqueRow[]>((resolve, reject) => {
    source.watchResults(resolve, () => reject(new Error('Invalid session')));
  });
}

function snapshot(data: object) {
  sdk.read.mockImplementation((_query, _options, next) => next({ metadata: {}, ...data }));
}

it('waits for authoritative results and clears them on loss of server confirmation', () => {
  const show = vi.fn(), fail = vi.fn();
  stationSource('player').watchResults(show, fail);
  const next = sdk.read.mock.calls[0][2];
  const docs = [{ id: 'rep', metadata: {}, data: () => record }];
  next({ metadata: { fromCache: true }, docs });
  expect(show).not.toHaveBeenCalled();
  expect(fail).not.toHaveBeenCalled();
  next({ metadata: {}, docs });
  expect(show).toHaveBeenCalledWith([row]);
  next({ metadata: {}, docs: [] });
  expect(show).toHaveBeenLastCalledWith([]);
  next({ metadata: { fromCache: true }, docs });
  next({ metadata: { hasPendingWrites: true }, docs });
  expect(fail).toHaveBeenCalledTimes(2);
  expect(show).toHaveBeenCalledTimes(2);
});

it('waits for server-confirmed coach notes on first load and clears them on lost confirmation', async () => {
  const source = stationSource('player'), show = vi.fn();
  snapshot({ docs: [{ id: 'rep', metadata: {}, data: () => record }] });
  await readResults(source);
  sdk.read.mockReset();
  source.watchSummary!(show);
  const [, , next, fail] = sdk.read.mock.calls[0];
  const data = () => ({ schemaVersion: 1, targetType: 'stationSummary', playerId: 'player', summary: 'Look up.',
    sessions: [{ sessionId: record.sessionId, drillType: record.drillType, repIds: ['rep'],
      results: [{ sourceTakeId: 'take', repNumber: 1, recordedAtMs: 42, passSpeedMps: 10 }] }] });
  next({ metadata: { fromCache: true }, data });
  expect(show).not.toHaveBeenCalled();
  next({ metadata: {}, data });
  expect(show).toHaveBeenLastCalledWith('Look up.');
  next({ metadata: { fromCache: true }, data });
  expect(show).toHaveBeenLastCalledWith(null);
  fail();
  expect(show).toHaveBeenCalledTimes(3);
});

it('lists all reviewed drills without reusing passing results for other recordings', async () => {
  const run = { ...record, drillType: 'receiveTurn', sessionId: 'testing_session_technique_receiveTurn',
    sourceTakeId: 'other', dribbleSpeedMps: 2.81, touchCount: 6 };
  const shot = { ...record, drillType: 'finishPass', sessionId: 'testing_session_technique_finishPass',
    sourceTakeId: 'strike', shotSpeedMps: 18.42, isGoal: true, shotAccuracyPct: 69, shotScorePct: 66 };
  const set = { ...record, stationId: 'ballMastery', stationType: 'ballMastery', algorithmVersion: 'mastery-v1',
    drillType: 'BM-001', sessionId: 'testing_session_ballMastery_BM-001', sourceTakeId: 'workout_1',
    masteryCount: 64, masteryDurationS: 30, masteryUnit: 'touches', masteryRatePerS: 64 / 30 };
  snapshot({ docs: [
    { id: 'rep', metadata: {}, data: () => record }, { id: 'run', metadata: {}, data: () => run },
    { id: 'shot', metadata: {}, data: () => shot }, { id: 'set', metadata: {}, data: () => set },
  ] });
  const results = await readResults();
  expect(results).toMatchObject([
    { drill: 'passing', speed: 10 }, { drill: 'dribbling', speed: 2.81, hit: null, video: null },
    { drill: 'shooting', speed: 18.42, accuracy: 69, shotScore: 66, hit: null, isGoal: true, video: null },
    { drill: 'mastery', mastery: { title: 'Toe Taps', count: 64, rate: 64 / 30 }, speed: null, replay: null, video: null },
  ]);
  expect(sdk.read).toHaveBeenCalledOnce();
});

it('requests only the active player’s station and ignores pending, cached and unrelated records', async () => {
  const doc = { id: 'rep', metadata: {}, data: () => record };
  snapshot({ docs: [doc, { ...doc, metadata: { fromCache: true } },
    { ...doc, metadata: { hasPendingWrites: true } }, { ...doc, data: () => ({ ...record, playerDocId: 'other' }) }] });
  await expect(readResults()).resolves.toEqual([row]);
  expect(sdk.collection).toHaveBeenCalledWith({}, 'players', 'player', 'reps');
  expect(sdk.where).toHaveBeenCalledWith('stationType', 'in', ['technique', 'ballMastery']);
});

it('clears results and rejects late replies when the session changes', async () => {
  const source = stationSource('player'), clear = vi.fn();
  source.onSessionEnd!(clear);
  sdk.read.mockImplementation((_query, _options, next) => {
    sdk.auth.currentUser = { uid: 'different', isAnonymous: false };
    sdk.watch.mock.calls[0][1](sdk.auth.currentUser);
    next({ metadata: {}, docs: [] });
  });
  await expect(readResults(source)).rejects.toThrow(/session/);
  expect(clear).toHaveBeenCalledOnce();
  sdk.auth.currentUser.isAnonymous = true;
  await expect(readResults()).rejects.toThrow(/session/);
  expect(sdk.read).toHaveBeenCalledOnce();
});

it('checks the replay bytes against the reviewed digest', async () => {
  const sha256 = await replayHash(new TextEncoder().encode('{}'));
  const replay = { path: folder + 'replay.v1.json', generation: '3', sha256 };
  sdk.metadata.mockResolvedValue({ fullPath: replay.path, generation: '3', contentType: 'application/json', size: 2,
    customMetadata: { posetekLocalProcessed: 'true', stationReplaySha256: sha256 } });
  const source = stationSource('player');
  await expect(source.replay({ ...row, replay })).resolves.toBe('{}');
  sdk.blob.mockResolvedValue(new Blob(['[]']));
  await expect(source.replay({ ...row, replay })).rejects.toThrow(/checksum/);
});

it('rejects wrong owners and mismatched takes before fetching the movie', async () => {
  await expect(stationSource('other').camera(row)).rejects.toThrow();
  expect(sdk.metadata).not.toHaveBeenCalled();
  sdk.metadata.mockResolvedValue(video);
  await expect(stationSource('player').camera({ ...row, take: 'other' })).rejects.toThrow(/metadata/);
  expect(sdk.blob).not.toHaveBeenCalled();
});

it('requires a generation-pinned movie grant before returning a typed blob', async () => {
  const source = stationSource('player');
  sdk.metadata.mockResolvedValue(video);
  await expect(source.camera(row)).resolves.toMatchObject({ size: 2, type: 'video/mp4' });
  sdk.metadata.mockResolvedValueOnce({ ...video, generation: '4' });
  await expect(source.camera(row)).rejects.toThrow(/metadata/);
});

const profilePath = 'player/station-results/session/profile.v1.json';
const binding = { profileStoragePath: profilePath, profileGeneration: '7', profileSlot: 'P01', profileRepNumber: 19 };
const athlete = { slot: 'P01', name: 'Example', group: 'U12', ids: [19] };
const medians = { allScope: 'team', all: { vpass: [14, 4], release: [0.5, 2], pass: [101, 4] },
  band: { vpass: [13.5, 3], release: [false, 4], pass: [0, 3] } };
const attempt = { rep: 19, slot: 'P01', drill: 'Pass', sourceTakeId: 'take', peerMedians: medians };
const trials = [{ rep: 10002, drill: 'Pass' }, { rep: 10010, drill: 'Dribble', route: { score: 95 } },
  { rep: 10018, drill: 'Shot' }];
const profile = { format: 'technique-review-v1', roster: [athlete], cameraFiles: [], phases: [{ n: 19 }], reps: [attempt, ...trials] };

it('downloads only the selected athlete’s verified profile and checks generations, tags and bytes', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify(profile));
  const profileSha256 = await replayHash(bytes);
  const data = { ...record, ...binding, profileSha256 };
  const source = stationSource('player');
  snapshot({ docs: [{ id: 'rep', metadata: {}, data: () => data }] });
  const [item] = await readResults(source);
  expect(techniqueRow('player', 'rep', { ...data, profileStoragePath: 'other/' + profilePath })?.profile).toBeUndefined();
  await expect(source.profile!(row)).resolves.toBeUndefined();
  expect(sdk.metadata).not.toHaveBeenCalled();
  const meta = { fullPath: profilePath, generation: '7', contentType: 'application/json', size: bytes.length,
    customMetadata: { posetekLocalProcessed: 'true', playerDocId: 'player', testingEventId: 'session', profileSlot: 'P01', profileSha256 } };
  sdk.metadata.mockResolvedValue(meta);
  sdk.blob.mockResolvedValue(new Blob([bytes]));
  await expect(loadAttempt(source, item)).resolves.toMatchObject({ rep: null, peers: [
    { label: 'Ball speed', team: 14, teamCount: 4, band: 13.5, bandCount: 3, group: 'U12' },
    { label: 'Accuracy', team: undefined, band: 0, bandCount: 3 },
  ] });
  expect(sdk.read).toHaveBeenCalledOnce();
  expect(sdk.blob).toHaveBeenCalledWith(profilePath);
  sdk.metadata.mockResolvedValueOnce({ ...meta, customMetadata: { ...meta.customMetadata, profileSlot: 'P02' } });
  await expect(source.profile!(item)).rejects.toThrow(/metadata/);
  sdk.metadata.mockResolvedValueOnce({ ...meta, generation: '8' });
  await expect(source.profile!(item)).rejects.toThrow(/metadata/);
  sdk.blob.mockResolvedValue(new Blob([new Uint8Array(bytes.length)]));
  await expect(source.profile!(item)).rejects.toThrow(/checksum/);
});

it('withholds unconfirmed team and unknown age medians, unrelated takes, extra roster rows and orphaned phases', () => {
  const item = techniqueRow('player', 'rep', { ...record, ...binding, profileSha256: 'a'.repeat(64) })!;
  const read = (changes: object) => profileForAttempt({ ...profile, ...changes }, item, [item])?.peers ?? [];
  expect(read({ roster: [{ ...athlete, group: 'Unknown' }] })).toMatchObject([{ team: 14, band: undefined }]);
  expect(read({ reps: [{ ...attempt, peerMedians: { ...medians, allScope: 'event' } }, ...trials] })[0])
    .toMatchObject({ team: undefined, band: 13.5 });
  for (const bad of [
    { roster: [athlete, athlete] }, { roster: [{ ...athlete, ids: [20] }] }, { phases: [{ n: 20 }] },
    { reps: [{ ...attempt, sourceTakeId: 'other' }, ...trials] }, { reps: [attempt, ...trials.slice(1)] },
    { reps: [attempt, { ...trials[0], slot: 'P02' }, ...trials.slice(1)] }, { cameraFiles: ['movie'] },
  ]) expect(read(bad)).toEqual([]);
});

it('loads a passing ghost from the same verified profile as peer medians without demo files', async () => {
  const joints = Array.from({ length: 17 }, () => [0,0,1]);
  const replay = { schemaVersion: 1, sourceTakeId: 'take', drillType: 'receivePass', window: [.9, 2],
    pose: [{ t: 1, joints, segment: 0 }], points: [], touches: [], motion: [], phases: [] };
  const trial = { ...trials[0], gateX: 1, result: 'Gate', mark: 'Entry', anchor: 2, release: .4, speed: 14,
    window: [1.9, 3], pose: [[2, joints, 0]], points: [[2, 0, .1, 0, .11, 0]] };
  const reviewed = { ...attempt, ref: 10002, gateX: -1.25, mark: 'Entry', anchor: 1, window: replay.window };
  const files: Record<string, Uint8Array<ArrayBuffer>> = {};
  const replayStoragePath = folder + 'replay.v1.json';
  const source = stationSource('player');
  async function read(changes = {}, ghost = {}) {
    files[profilePath] = new TextEncoder().encode(JSON.stringify({ ...profile,
      reps: [{ ...reviewed, ...changes }, { ...trial, ...ghost }, ...trials.slice(1)] }));
    files[replayStoragePath] = new TextEncoder().encode(JSON.stringify(replay));
    const data = { ...record, ...binding, gateCrossingXM: -1.25, gateHit: true, passAccuracyPct: 100,
      replayStoragePath, replayGeneration: '7', replaySha256: await replayHash(files[replayStoragePath]),
      profileSha256: await replayHash(files[profilePath]) };
    snapshot({ docs: [{ id: 'rep', metadata: {}, data: () => data }] });
    sdk.metadata.mockImplementation(async (path: string) => ({ fullPath: path, generation: '7', size: files[path].length,
      contentType: 'application/json', customMetadata: { posetekLocalProcessed: 'true', playerDocId: 'player',
        testingEventId: 'session', profileSlot: 'P01', profileSha256: data.profileSha256, stationReplaySha256: data.replaySha256 } }));
    sdk.blob.mockImplementation(async (path: string) => new Blob([files[path]]));
    const [row] = await readResults(source);
    return loadAttempt(source, row);
  }
  const { rep, peers } = await read();
  expect(rep?.reference).toMatchObject({ mirrored: true, manual: '0.40', metrics: { speed: 14, accuracy: 80 } });
  expect(rep?.reference?.track.ball[0]).toMatchObject({ t: 1, point: [-.1, 0, .11] });
  expect(peers[0].label).toBe('Ball speed');
  expect(sdk.blob).toHaveBeenCalledTimes(2);
  for (const patch of [{ sourceTakeId: 'another' }, { ref: 10018 }, { window: [0, 1] }, { rawA: 'clip.mov' },
    { weak: true }, { noSync: true }, { releaseSync: true }, { gateX: 1.25 }]) {
    expect((await read(patch)).rep?.title).toBe('Solo replay');
  }
  for (const patch of [{ pose: [[2, [[]], 0]] }, { result: null }, { result: 'Unclear' }, { gateX: 1.64 }]) {
    expect((await read({}, patch)).rep?.title).toBe('Solo replay');
  }
});

it('pairs reviewed speeds with their own D1 trials from one verified download even without replay sync', async () => {
  const pass = { ...attempt, ref: 10002, mark: 'Approximate entry', noSync: true };
  const shot = { rep: 27, slot: athlete.slot, drill: 'Shot', sourceTakeId: 'strike', ref: 10018, inferred: true };
  const source = stationSource('player');
  async function read(passTrial: unknown, shotTrial: unknown, patch = {}, metadata = {}) {
    const bundle = { ...profile, roster: [{ ...athlete, ids: [19, 27] }],
      reps: [{ ...trials[2], speed: shotTrial }, shot, { ...pass, ...patch }, trials[1], { ...trials[0], speed: passTrial }] };
    const bytes = new TextEncoder().encode(JSON.stringify(bundle));
    const profileSha256 = await replayHash(bytes);
    const data = { ...record, ...binding, profileSha256 };
    snapshot({ docs: [{ id: 'pass', metadata: {}, data: () => data },
      { id: 'shot', metadata: {}, data: () => ({ ...data, drillType: 'finishPass', profileRepNumber: 27,
        sessionId: 'testing_session_technique_finishPass', sourceTakeId: 'strike', shotSpeedMps: 18.23 }) }] });
    sdk.metadata.mockResolvedValue({ fullPath: profilePath, generation: '7', contentType: 'application/json', size: bytes.length,
      customMetadata: { posetekLocalProcessed: 'true', playerDocId: 'player', testingEventId: 'session',
        profileSlot: 'P01', profileSha256, ...metadata } });
    sdk.blob.mockResolvedValue(new Blob([bytes]));
    const results: TrialComparison[] = [];
    await loadTrialComparisons(source, await readResults(source), result => results.push(result));
    return results;
  }
  expect(await read(12.34, 21.71)).toMatchObject([
    { row: { id: 'pass' }, label: 'Pass speed', unit: 'm/s', player: 10, trial: 12.34 },
    { row: { id: 'shot' }, label: 'Shot speed', unit: 'm/s', player: 18.23, trial: 21.71 },
  ]);
  expect(sdk.metadata).toHaveBeenCalledOnce();
  expect(sdk.blob).toHaveBeenCalledOnce();
  expect(sdk.blob.mock.calls[0][0]).toBe(profilePath);
  expect(await read(16, null)).toMatchObject([{ label: 'Pass speed', trial: 16 }]);
  expect(await read('12', 20)).toMatchObject([{ label: 'Shot speed', trial: 20 }]);
  expect(await read(-1, undefined)).toEqual([]);
  for (const patch of [{ ref: 10018 }, { sourceTakeId: 'other' }, { videoUrl: 'private' }]) {
    expect(await read(16, 20, patch)).toEqual([]);
  }
  for (const metadata of [{ testingEventId: 'other' }, { playerDocId: 'other' }, { profileSlot: 'P02' },
    { posetekLocalProcessed: 'false' }, { firebaseStorageDownloadTokens: 'unexpected' }]) {
    expect(await read(16, 20, {}, metadata)).toEqual([]);
  }
});

it('discards a late profile if a new authoritative snapshot has already replaced the reviewed rows', async () => {
  const source = stationSource('player');
  const bytes = new TextEncoder().encode(JSON.stringify(profile));
  const profileSha256 = await replayHash(bytes);
  const data = { ...record, ...binding, profileSha256 };
  snapshot({ docs: [{ id: 'rep', metadata: {}, data: () => data }] });
  sdk.metadata.mockResolvedValue({ fullPath: profilePath, generation: '7', contentType: 'application/json', size: bytes.length,
    customMetadata: { posetekLocalProcessed: 'true', playerDocId: 'player', testingEventId: 'session', profileSlot: 'P01', profileSha256 } });
  sdk.blob.mockResolvedValue(new Blob([bytes]));
  const [old] = await readResults(source);
  const late = source.profile!(old);
  const [current] = await readResults(source);
  const fresh = source.profile!(current);
  await expect(late).resolves.toBeUndefined();
  await expect(fresh).resolves.toMatchObject({ attempt, trial: trials[0] });
  expect(sdk.blob).toHaveBeenCalledTimes(2);
});


it('requests only a rep and kind, rejects mismatched grants and never follows redirects', async () => {
  const source = stationSource('player');
  const url = signed(video.fullPath, '2');
  for (const bad of [url.replace('test-bucket', 'other'), url.replace('storage.googleapis.com', 'example.org'),
      url.replace('/player/', '/other/'), url.replace('generation=2', 'generation=3'), url + '&generation=4',
      url.replace('Expires=60', 'Expires=900'), url + '&token=test']) {
    sdk.metadata.mockResolvedValueOnce({ ...video, url: bad });
    await expect(source.camera(row)).rejects.toThrow(/metadata/);
  }
  sdk.metadata.mockResolvedValueOnce({ ...video, downloadTokens: ['unexpected'] });
  await expect(source.camera(row)).rejects.toThrow(/metadata/);
  expect(sdk.metadata).toHaveBeenCalledWith(video.fullPath, { playerId: 'player', repId: 'rep', stationAsset: 'video' });
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects size changes or sign-out between authorization and playback', async () => {
  const source = stationSource('player');
  sdk.metadata.mockResolvedValue(video);
  sdk.blob.mockResolvedValueOnce(new Blob(['too long']));
  await expect(source.camera(row)).rejects.toThrow(/response/);
  sdk.blob.mockImplementationOnce(() => {
    sdk.auth.currentUser = { uid: 'another', isAnonymous: false };
    return new Blob(['{}']);
  });
  await expect(source.camera(row)).rejects.toThrow(/session/);
});
