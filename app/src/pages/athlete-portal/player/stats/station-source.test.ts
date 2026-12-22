import { beforeEach, expect, it, vi } from 'vitest';
import { techniqueRow, replayHash } from './reviewed-technique';
import { stationSource } from './station-source';

const sdk = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'staff', isAnonymous: false } },
  watch: vi.fn(), collection: vi.fn(), where: vi.fn(), read: vi.fn(), metadata: vi.fn(), blob: vi.fn(),
}));
vi.mock('firebase/app', () => ({ getApp: () => ({}) }));
vi.mock('firebase/auth', () => ({ getAuth: () => sdk.auth, onAuthStateChanged: sdk.watch }));
vi.mock('firebase/firestore', () => ({ getFirestore: () => ({}), collection: sdk.collection,
  where: sdk.where, query: vi.fn(), getDocsFromServer: sdk.read }));
vi.mock('firebase/storage', () => ({ getStorage: () => ({}), ref: (_: unknown, path: string) => path,
  getMetadata: sdk.metadata, getBlob: sdk.blob }));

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
});

it('lists all reviewed drills without reusing passing results for other recordings', async () => {
  const run = { ...record, drillType: 'receiveTurn', sessionId: 'testing_session_technique_receiveTurn',
    sourceTakeId: 'other', dribbleSpeedMps: 2.81, touchCount: 6 };
  const shot = { ...record, drillType: 'finishPass', sessionId: 'testing_session_technique_finishPass',
    sourceTakeId: 'strike', shotSpeedMps: 18.42, isGoal: true, shotAccuracyPct: 69, shotScorePct: 66 };
  const set = { ...record, stationId: 'ballMastery', stationType: 'ballMastery', algorithmVersion: 'mastery-v1',
    drillType: 'BM-001', sessionId: 'testing_session_ballMastery_BM-001', sourceTakeId: 'workout_1',
    masteryCount: 64, masteryDurationS: 30, masteryUnit: 'touches', masteryRatePerS: 64 / 30 };
  sdk.read.mockResolvedValue({ docs: [
    { id: 'rep', metadata: {}, data: () => record }, { id: 'run', metadata: {}, data: () => run },
    { id: 'shot', metadata: {}, data: () => shot }, { id: 'set', metadata: {}, data: () => set },
  ] });
  const results = await stationSource('player').results();
  expect(results).toMatchObject([
    { drill: 'passing', speed: 10 }, { drill: 'dribbling', speed: 2.81, hit: null, video: null },
    { drill: 'shooting', speed: 18.42, accuracy: 69, shotScore: 66, hit: null, isGoal: true, video: null },
    { drill: 'mastery', mastery: { title: 'Toe Taps', count: 64, rate: 64 / 30 }, speed: null, replay: null, video: null },
  ]);
  expect(sdk.read).toHaveBeenCalledOnce();
});

it('requests only the active player’s station and ignores pending, cached and unrelated records', async () => {
  const doc = { id: 'rep', metadata: {}, data: () => record };
  sdk.read.mockResolvedValue({ docs: [doc, { ...doc, metadata: { fromCache: true } },
    { ...doc, metadata: { hasPendingWrites: true } }, { ...doc, data: () => ({ ...record, playerDocId: 'other' }) }] });
  await expect(stationSource('player').results()).resolves.toEqual([row]);
  expect(sdk.collection).toHaveBeenCalledWith({}, 'players', 'player', 'reps');
  expect(sdk.where).toHaveBeenCalledWith('stationType', 'in', ['technique', 'ballMastery']);
});

it('clears results and rejects late replies when the session changes', async () => {
  const source = stationSource('player'), clear = vi.fn();
  source.onSessionEnd!(clear);
  sdk.read.mockImplementation(async () => {
    sdk.auth.currentUser = { uid: 'different', isAnonymous: false };
    sdk.watch.mock.calls[0][1](sdk.auth.currentUser);
    return { docs: [] };
  });
  await expect(source.results()).rejects.toThrow(/session/);
  expect(clear).toHaveBeenCalledOnce();
  sdk.auth.currentUser.isAnonymous = true;
  await expect(stationSource('player').results()).rejects.toThrow(/session/);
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

it('checks movie generation again after download before returning a typed blob', async () => {
  const source = stationSource('player');
  sdk.metadata.mockResolvedValue(video);
  await expect(source.camera(row)).resolves.toMatchObject({ size: 2, type: 'video/mp4' });
  sdk.metadata.mockResolvedValueOnce(video).mockResolvedValueOnce({ ...video, generation: '4' });
  await expect(source.camera(row)).rejects.toThrow(/metadata/);
});
