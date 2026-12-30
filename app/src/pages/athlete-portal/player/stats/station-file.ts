import type { FirebaseApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';

type StationRequest = { playerId: string; repId: string; stationAsset: 'profile' | 'replay' | 'video' };
type StationGrant = {
  fullPath: string;
  generation: string;
  size: number;
  contentType: string;
  customMetadata: Record<string, string>;
  url: string;
};

// Firebase's object metadata endpoint can issue a persistent download token.
// Only the owner-scoped server reader inspects metadata. It derives the file
// from the reviewed rep and signs one immutable generation for one minute.
export async function stationFile(app: FirebaseApp, request: StationRequest, path: string, generation: string) {
  const reader = httpsCallable<StationRequest, StationGrant>(getFunctions(app, 'us-central1'), 'getAthleteRepMedia');
  const { data } = await reader(request);
  const bucket = app.options.storageBucket;
  const url = new URL(data.url);
  const query = url.searchParams;
  if (!bucket || url.origin !== 'https://storage.googleapis.com' || url.username || url.password || url.hash ||
      url.pathname !== '/' + bucket + '/' + path || data.fullPath !== path || data.generation !== generation ||
      query.getAll('generation').length !== 1 || query.get('generation') !== generation ||
      !/^(?:[1-9]|[1-5][0-9]|60)$/.test(query.get('X-Goog-Expires') ?? '') || !query.get('X-Goog-Signature') ||
      query.has('token') || 'downloadTokens' in data || data.customMetadata?.firebaseStorageDownloadTokens != null) {
    throw new Error('Recording metadata mismatch.');
  }
  return data;
}

export async function readStationFile({ url, size, contentType }: StationGrant) {
  const response = await fetch(url, {
    cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (response.status !== 200 || !response.body || response.headers.get('content-type')?.split(';')[0] !== contentType ||
      Number(response.headers.get('content-length')) !== size) {
    await response.body?.cancel();
    throw new Error('Recording response mismatch.');
  }
  const blob = await response.blob();
  if (blob.size !== size) throw new Error('Recording changed during playback.');
  return blob.slice(0, size, contentType);
}
