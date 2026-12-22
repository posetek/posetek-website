import { getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { collection, getDocsFromServer, getFirestore, query, where } from 'firebase/firestore';
import { getBlob, getMetadata, getStorage, ref } from 'firebase/storage';
import { techniqueRow, replayHash, type TechniqueRow } from './reviewed-technique';

export type StationSource = {
  results(): Promise<TechniqueRow[]>;
  replay(row: TechniqueRow): Promise<string>;
  camera(row: TechniqueRow): Promise<Blob>;
  onSessionEnd?(clear: () => void): () => void;
  reviews?: Partial<Record<TechniqueRow['drill'], { context: string; reference: string }>>;
};

export function stationSource(player: string, app: FirebaseApp = getApp()): StationSource {
  const auth = getAuth(app), actor = auth.currentUser;
  function checkSession() {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(player) || !actor || actor.isAnonymous || actor !== auth.currentUser) {
      throw new Error('The signed-in player session changed.');
    }
  }

  async function download(row: TechniqueRow, file: TechniqueRow['video'] | TechniqueRow['replay']) {
    checkSession();
    // techniqueRow validates the exact event, drill and rep path on the reviewed row.
    if (!file || row.player !== player || !file.path.startsWith(player + '/station-results/') ||
        !/^[1-9][0-9]*$/.test(file.generation)) {
      throw new Error('Recording unavailable for this player.');
    }
    const { path, generation } = file;
    const object = ref(getStorage(app), path);
    const movie = 'mime' in file;
    const mime = movie ? file.mime : 'application/json';
    const tag = movie ? 'sourceTakeId' : 'stationReplaySha256';
    const expected = movie ? row.take : file.sha256;
    async function checkedSize() {
      const meta = await getMetadata(object);
      checkSession();
      const tags = meta.customMetadata;
      if (meta.fullPath !== path || meta.generation !== generation || meta.contentType !== mime ||
          !Number.isSafeInteger(meta.size) || meta.size <= 0 || meta.size > (movie ? 512 : 8) * 1024 * 1024 ||
          tags?.posetekLocalProcessed !== 'true' || tags.firebaseStorageDownloadTokens || meta.downloadTokens?.length ||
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

  return {
    onSessionEnd: clear => onAuthStateChanged(auth, user => {
      if (!user || user.isAnonymous || user !== actor) clear();
    }),
    async results() {
      checkSession();
      const reps = collection(getFirestore(app), 'players', player, 'reps');
      const snapshot = await getDocsFromServer(query(reps, where('stationType', 'in', ['technique', 'ballMastery'])));
      checkSession();
      return snapshot.docs.filter(doc => !doc.metadata.fromCache && !doc.metadata.hasPendingWrites)
        .map(doc => techniqueRow(player, doc.id, doc.data())).filter(row => row !== null)
        .sort((a, b) => b.recordedAt - a.recordedAt || b.number - a.number);
    },
    async replay(row) {
      const blob = await download(row, row.replay);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (await replayHash(bytes) !== row.replay?.sha256) throw new Error('Replay checksum mismatch.');
      checkSession();
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    },
    camera: row => download(row, row.video),
  };
}
