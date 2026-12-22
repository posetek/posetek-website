import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { stationSource, type StationSource } from './station-source';

const files = import.meta.glob<string>(['/reference.json.local', '/context.json.local',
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
export async function demoSource(): Promise<StationSource> {
  if (!import.meta.env.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    throw new Error('Reviewed technique preview requires local development.');
  }
  const { auth, app } = local ??= localApp();
  if (!auth.currentUser) {
    login ??= signInWithEmailAndPassword(auth, 'pass@example.test', 'local-pass-preview').finally(() => { login = undefined; });
    await login;
  }
  return { ...stationSource('demo-player', app), reviews: {
    passing: { context: files['/context.json.local'], reference: files['/reference.json.local'] },
    shooting: { context: files['/shot-context.json.local'], reference: files['/shot-reference.json.local'] },
    dribbling: { context: files['/run-context.json.local'], reference: files['/run-reference.json.local'] },
  } };
}
