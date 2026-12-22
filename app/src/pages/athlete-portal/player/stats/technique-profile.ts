import { getBytes, getMetadata, getStorage, ref } from 'firebase/storage';
import type { ProfilePointer, StationRep } from './station-results';

const limit = 16 * 1024 * 1024;
const trials = new Map([[10002, 'Pass'], [10010, 'Dribble'], [10018, 'Shot']]);
const drills = new Map([['receivePass', 'Pass'], ['receiveTurn', 'Dribble'], ['finishPass', 'Shot']]);

type Metadata = {
  fullPath: string; generation: string; size: number; contentType?: string;
  customMetadata?: Record<string, string | undefined>;
};

export function profileMetadata(pointer: ProfilePointer, meta: Metadata) {
  const m = meta.customMetadata;
  return meta.fullPath === pointer.path && meta.contentType === 'application/json' && meta.generation === pointer.generation
    && Number.isSafeInteger(meta.size) && meta.size > 0 && meta.size <= limit
    && m?.posetekLocalProcessed === 'true' && m.playerDocId === pointer.player && m.testingEventId === pointer.event
    && !m.firebaseStorageDownloadTokens && m.profileSlot === pointer.slot && m.profileSha256 === pointer.sha256;
}

// A fragment chooses among already-authorized rows. It is never a Firebase key.
export function linkedEvent(rows: StationRep[], hash: string) {
  if (!/^#P[0-9]{1,4}$/.test(hash)) return null;
  return rows.find(r => r.station === 'technique' && r.profile?.slot === hash.slice(1))?.event ?? null;
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

// The offline viewer accepts whole rosters. Its signed-in adapter accepts one
// roster slot, a one-to-one join to reviewed attempts, and exactly three trials.
export function profileMatches(raw: unknown, pointer: ProfilePointer, rows: StationRep[]) {
  if (!record(raw) || raw.format !== 'technique-review-v1' || !Array.isArray(raw.roster) || raw.roster.length !== 1
    || !Array.isArray(raw.cameraFiles) || raw.cameraFiles.length || !Array.isArray(raw.phases) || !Array.isArray(raw.reps)
    || Object.keys(raw).some(key => !['format', 'roster', 'cameraFiles', 'phases', 'reps'].includes(key))) return false;
  const player = raw.roster[0];
  if (!record(player) || player.slot !== pointer.slot || player.demo || player.pending || typeof player.name !== 'string'
    || typeof player.group !== 'string' || !Array.isArray(player.ids) || !player.ids.length || player.ids.length > 500) return false;
  const ids = new Set(player.ids);
  const attempts = new Map<number, StationRep>();
  for (const item of rows) {
    const p = item.profile;
    if (item.event !== pointer.event || item.station !== 'technique') continue;
    if (!p) return false;
    if (p.path !== pointer.path || p.player !== pointer.player || p.slot !== pointer.slot || p.generation !== pointer.generation
      || p.sha256 !== pointer.sha256 || attempts.has(p.number) || !ids.has(p.number) || trials.has(p.number)) return false;
    attempts.set(p.number, item);
  }
  if (ids.size !== player.ids.length || ids.size !== attempts.size || raw.reps.length !== ids.size + trials.size) return false;
  const seen = new Set<number>();
  for (const rep of raw.reps) {
    if (!record(rep) || typeof rep.rep !== 'number' || seen.has(rep.rep)) return false;
    if (rep.ref != null && (typeof rep.ref !== 'number' || trials.get(rep.ref) !== rep.drill)) return false;
    seen.add(rep.rep);
    if (trials.has(rep.rep)) {
      if (rep.slot != null || trials.get(rep.rep) !== rep.drill || rep.name || rep.sourceTakeId || rep.playerDocId
        || (rep.rep === 10010 && !rep.route)) return false;
      continue;
    }
    const item = attempts.get(rep.rep);
    if (!item || rep.slot !== pointer.slot || rep.sourceTakeId !== item.sourceTakeId || rep.drill !== drills.get(item.drill)) return false;
  }
  return raw.phases.every(p => record(p) && typeof p.n === 'number' && seen.has(p.n));
}

export async function loadProfile(pointer: ProfilePointer, rows: StationRep[], active: () => boolean) {
  const object = ref(getStorage(), pointer.path);
  const before = await getMetadata(object);
  if (!active() || !profileMetadata(pointer, before)) return null;
  const bytes = await getBytes(object, before.size);
  if (!active() || bytes.byteLength !== before.size) return null;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, n => n.toString(16).padStart(2, '0')).join('') !== pointer.sha256) return null;
  const after = await getMetadata(object);
  if (!active() || !profileMetadata(pointer, after) || after.size !== before.size) return null;
  const input = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const data = JSON.parse(input, (key, value: unknown) => {
    if (['__proto__', 'constructor', 'prototype', 'rawA', 'rawB', 'videoUrl', 'storagePath', 'videoStoragePath'].includes(key)
      || (typeof value === 'number' && !Number.isFinite(value))
      || (typeof value === 'string' && /[<>]|(?:https?|gs|file|blob|data|javascript):|[\\/]|\.(?:mov|mp4)\b/i.test(value))) {
      throw new Error('Unexpected profile field');
    }
    return value;
  });
  if (!profileMatches(data, pointer, rows)) return null;
  // Some weak/noSync exports omit the reference key. The reviewed trials are
  // fixed per drill, so only the lookup key can be restored here.
  let patched = false;
  for (const rep of data.reps) {
    if (rep.ref != null) continue;
    rep.ref = [...trials].find(([, drill]) => drill === rep.drill)?.[0];
    patched = true;
  }
  return patched ? JSON.stringify(data) : input;
}
