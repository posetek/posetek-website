import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, getBytes, getMetadata, ref } from 'firebase/storage';
import { stationSource, type StationSource } from './station-source';
import { poseFrames } from '../../../../lib/pose-playback';
import { replayHash } from './reviewed-technique';
import { buildRepReplay, type RepReplay } from './rep-sequence';

const files = import.meta.glob<string>(['/reference.json.local', '/context.json.local',
  '/pass-movement.json.local', '/run-movement.json.local', '/shot-movement.json.local',
  '/run-reference.json.local', '/run-context.json.local', '/shot-reference.json.local', '/shot-context.json.local'],
  { query: '?raw', import: 'default', eager: true });

function localApp() {
  const projectId = 'demo-posetek-pass', host = '127.0.0.1';
  const app = initializeApp({ projectId, storageBucket: projectId + '.firebasestorage.app',
    apiKey: 'demo-api-key', appId: '1:000000000000:web:posetekpass' }, projectId);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://' + host + ':19096', { disableWarnings: true });
  connectFirestoreEmulator(getFirestore(app), host, 18196);
  connectStorageEmulator(getStorage(app), host, 19296);
  return { auth, app };
}

let local: ReturnType<typeof localApp> | undefined;
let login: Promise<unknown> | undefined;
export async function demoSource(): Promise<StationSource & { jump: typeof jump }> {
  if (!import.meta.env.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    throw new Error('Reviewed technique preview requires local development.');
  }
  const { auth, app } = local ??= localApp();
  if (!auth.currentUser) {
    login ??= signInWithEmailAndPassword(auth, 'pass@example.test', 'local-pass-preview').finally(() => { login = undefined; });
    await login;
  }
  return { ...stationSource('demo-player', app), jump, reviews: {
    passing: { movement: files['/pass-movement.json.local'], context: files['/context.json.local'], reference: files['/reference.json.local'] },
    shooting: { movement: files['/shot-movement.json.local'], context: files['/shot-context.json.local'], reference: files['/shot-reference.json.local'] },
    dribbling: { movement: files['/run-movement.json.local'], context: files['/run-context.json.local'], reference: files['/run-reference.json.local'] },
  } };
}

// Mirrors the isolated simulator's reviewed test. Never look up a real athlete or a URL from a record.
async function jump(onHeight: (meters: number) => void): Promise<RepReplay> {
  if (!local || !local.auth.currentUser) throw new Error('Missing local session');
  const { app, auth } = local, actor = auth.currentUser;
  const snap = await getDocFromServer(doc(getFirestore(app), 'players/demo-player/reps/demo-jump'));
  const row = snap.data();
  if (auth.currentUser !== actor || !row || snap.metadata.hasPendingWrites || snap.metadata.fromCache ||
      row.playerDocId !== 'demo-player' || row.testingEventId !== 'demo-event' || row.repType !== 'jump' ||
      row.sessionFolderName !== 'session7' || row.repNumber !== 1 || row.reviewStatus !== 'reviewed' ||
      row.processingStatus !== 'complete' || row.resultsValid !== true || row.failedAttempt === true ||
      row.resultStatus?.duplicate === true || !Number.isFinite(row.jumpHeight) || row.jumpHeight <= 0 || row.jumpHeight > 1)
    throw new Error('Missing reviewed jump');
  onHeight(row.jumpHeight);
  async function read(name: string) {
    const file = ref(getStorage(app), 'demo-player/jump/session7/kick1/' + name);
    const pointer = row?.artifacts?.[name];
    const meta = await getMetadata(file);
    if (!pointer || pointer.generation !== meta.generation || meta.fullPath !== file.fullPath ||
        meta.contentType !== 'application/json' || meta.size <= 0 || meta.size > 2097152 || auth.currentUser !== actor)
      throw new Error('Jump file unavailable');
    const bytes = new Uint8Array(await getBytes(file, meta.size));
    if (bytes.length !== meta.size || await replayHash(bytes) !== pointer.sha256 ||
        (await getMetadata(file)).generation !== meta.generation || auth.currentUser !== actor)
      throw new Error('Mismatched jump file');
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  const [pose, metadata, keys, torso, offsets] = await Promise.all(
    ['pose.json', 'metadata.json', 'key_frames.json', 'torso_midpoints.json', 'chest_offsets.json'].map(read));
  if (pose.length !== offsets.length || Math.abs(offsets[keys[3]]?.[1]) !== row.jumpHeight)
    throw new Error('Jump and result differ');
  const replay = buildRepReplay({ drill: 'jump', rep: row, metadata, frames: poseFrames(pose, metadata),
    tracking: null, json: { 'key_frames.json': keys, 'torso_midpoints.json': torso }, video: null });
  if (!replay || replay.peak == null || replay.resultMeters !== row.jumpHeight) throw new Error('No jump frame');
  return replay;
}
