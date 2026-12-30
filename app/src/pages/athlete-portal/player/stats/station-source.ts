import { getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { publishedSummary } from './coach-summary';
import { collection, doc, onSnapshot, getFirestore, query, where } from 'firebase/firestore';
import { getBlob, getMetadata, getStorage, ref } from 'firebase/storage';
import { techniqueRow, techniqueSample, replayHash, type TechniqueRow } from './reviewed-technique';
import { profileForAttempt, type AttemptProfile, type Peer } from './peer-medians';

export type { Peer };

export type StationSource = {
  watchResults(show: (rows: TechniqueRow[]) => void, fail: () => void): () => void;
  watchSummary?(show: (summary: string | null) => void): () => void;
  replay(row: TechniqueRow): Promise<string>;
  camera(row: TechniqueRow): Promise<Blob>;
  profile?(row: TechniqueRow): Promise<AttemptProfile | undefined>;
  onSessionEnd?(clear: () => void): () => void;
  reviews?: Partial<Record<TechniqueRow['drill'], { context: string; reference: string; movement?: string }>>;
};

// Fetch the optional profile once for both the ghost and peer comparisons.
export async function loadAttempt(source: StationSource, row: TechniqueRow) {
  const [text, profile] = await Promise.all([
    row.replay ? source.replay(row).catch(() => null) : null,
    row.profile ? source.profile?.(row).catch(() => undefined) : undefined,
  ]);
  const rep = text ? await techniqueSample(row, text, source.reviews?.[row.drill], profile) : null;
  return { rep, peers: profile?.peers ?? [] };
}

export function stationSource(player: string, app: FirebaseApp = getApp()): StationSource {
  const auth = getAuth(app), actor = auth.currentUser;
  let rows: TechniqueRow[] = [];
  const records = new Map<string, Record<string, unknown>>();
  function checkSession() {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(player) || !actor || actor.isAnonymous || actor !== auth.currentUser) {
      throw new Error('The signed-in player session changed.');
    }
  }

  async function download(row: TechniqueRow, file: TechniqueRow['video' | 'replay' | 'profile']) {
    checkSession();
    // techniqueRow validates the exact event, drill and rep path on the reviewed row.
    if (!file || row.player !== player || !file.path.startsWith(player + '/station-results/') ||
        !/^[1-9][0-9]*$/.test(file.generation)) {
      throw new Error('Recording unavailable for this player.');
    }
    const { path, generation } = file;
    const object = ref(getStorage(app), path);
    const movie = 'mime' in file;
    const profile = 'slot' in file;
    const mime = movie ? file.mime : 'application/json';
    const tag = movie ? 'sourceTakeId' : profile ? 'profileSha256' : 'stationReplaySha256';
    const expected = movie ? row.take : file.sha256;
    async function checkedSize() {
      const meta = await getMetadata(object);
      checkSession();
      const tags = meta.customMetadata;
      if (meta.fullPath !== path || meta.generation !== generation || meta.contentType !== mime ||
          !Number.isSafeInteger(meta.size) || meta.size <= 0 || meta.size > (movie ? 512 : profile ? 16 : 8) * 1024 * 1024 ||
          tags?.posetekLocalProcessed !== 'true' || tags.firebaseStorageDownloadTokens != null || meta.downloadTokens?.length ||
          (profile && (tags.playerDocId !== player || tags.testingEventId !== row.event || tags.profileSlot !== file.slot)) ||
          tags[tag] !== expected) {
        throw new Error('Recording metadata mismatch.');
      }
      return meta.size;
    }
    const size = await checkedSize();
    const blob = await getBlob(object, size);
    checkSession();
    if (blob.size !== size || await checkedSize() !== size) throw new Error('Recording changed during playback.');
    return blob.slice(0, size, mime);
  }

  async function text(row: TechniqueRow, file: TechniqueRow['replay' | 'profile']) {
    const blob = await download(row, file);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (await replayHash(bytes) !== file?.sha256) throw new Error('Recording checksum mismatch.');
    checkSession();
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }

  // One event bundle holds all three trials. Share only concurrent reads from this
  // snapshot, and validate every requested attempt independently against the full roster.
  const profiles = new Map<string, Promise<unknown>>();
  async function readProfile(row: TechniqueRow, file: NonNullable<TechniqueRow['profile']>): Promise<unknown> {
    return JSON.parse(await text(row, file), (key, value: unknown) => {
      if (['__proto__', 'constructor', 'prototype', 'rawA', 'rawB', 'videoUrl', 'storagePath', 'videoStoragePath'].includes(key) ||
          (typeof value === 'number' && !Number.isFinite(value)) ||
          (typeof value === 'string' && /[<>]|(?:https?|gs|file|blob|data|javascript):|[\\/]|\.(?:mov|mp4)\b/i.test(value))) {
        throw new Error('Unexpected profile data.');
      }
      return value;
    });
  }

  return {
    onSessionEnd: clear => onAuthStateChanged(auth, user => {
      if (!user || user.isAnonymous || user !== actor) clear();
    }),
    watchResults(show, fail) {
      checkSession();
      const reps = collection(getFirestore(app), 'players', player, 'reps');
      const stations = query(reps, where('stationType', 'in', ['technique', 'ballMastery']));
      let received = false;
      return onSnapshot(stations, { includeMetadataChanges: true }, snapshot => {
        if (!received && snapshot.metadata.fromCache && actor === auth.currentUser) return;
        received = true;
        profiles.clear();
        records.clear();
        rows = [];
        // Wait for the server on first load. Never average an offline or pending partial session.
        if (actor !== auth.currentUser || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return fail();
        for (const item of snapshot.docs) {
          if (item.metadata.fromCache || item.metadata.hasPendingWrites) continue;
          const data = item.data();
          const row = techniqueRow(player, item.id, data);
          if (!row) continue;
          records.set(item.id, data);
          rows.push(row);
        }
        show(rows.sort((a, b) => b.recordedAt - a.recordedAt || b.number - a.number));
      }, fail);
    },
    watchSummary(show) {
      checkSession();
      const ref = doc(getFirestore(app), 'players', player, 'aiAnalysisCorrections', 'station_summary');
      let received = false;
      return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
        if (!received && snapshot.metadata.fromCache && actor === auth.currentUser) return;
        received = true;
        if (actor !== auth.currentUser || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return show(null);
        show(publishedSummary(snapshot.data(), player, rows, records));
      }, () => show(null));
    },
    async profile(row) {
      if (!row.profile || !rows.includes(row)) return;
      const file = row.profile;
      const key = JSON.stringify([file.path, file.generation, file.sha256, file.slot]);
      let pending = profiles.get(key);
      if (!pending) {
        pending = readProfile(row, file).finally(() => {
          if (profiles.get(key) === pending) profiles.delete(key);
        });
        profiles.set(key, pending);
      }
      const bundle = await pending;
      checkSession();
      if (!rows.includes(row)) return;
      return profileForAttempt(bundle, row, rows);
    },
    replay: row => text(row, row.replay),
    camera: row => download(row, row.video),
  };
}
