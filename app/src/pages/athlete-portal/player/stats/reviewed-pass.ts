import { hipGap, passFrame, point, value, type PassSampleData, type PassTrack } from './pass-scene';

export type PassRow = {
  id: string; player: string; event: string; take: string; recordedAt: number; number: number;
  video: { path: string; generation: string; mime: string } | null;
  replay: { path: string; generation: string; sha256: string } | null;
  interval: number | null; speed: number | null; accuracy: number | null; crossingX: number | null; hit: boolean | null;
};

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const measurement = (v: unknown) => finite(v) && v >= 0 ? v : null;
const validId = (v: unknown): v is string => typeof v === 'string' && !!v && !v.includes('/') && v !== '.' && v !== '..';

function gateScore(x: number, hit: boolean) {
  const d = Math.abs(Math.abs(x) - 1.25);
  if (Math.abs(d - .39) <= 1e-9 || (d < .39) !== hit) return null;
  return Math.max(0, 100 - 80 * d - (hit ? 0 : 50));
}

export function passRow(player: string, id: string, data: Record<string, unknown>): PassRow | null {
  const { sourceTakeId: take, testingEventId: event, repNumber: number, sessionId, recordedAt: stamp } = data;
  const status = data.resultStatus as { duplicate?: unknown } | undefined;
  if (!validId(player) || !validId(id) || !validId(take) || !validId(event) || data.playerDocId !== player ||
      data.stationType !== 'technique' || data.stationId !== 'technique' || data.drillType !== 'receivePass' ||
      data.algorithmVersion !== 'technique-v1' || data.stationSchemaVersion !== 1 ||
      data.reviewStatus !== 'reviewed' || data.processingStatus !== 'completed' || data.resultsValid !== true ||
      data.failedAttempt === true || status?.duplicate === true || sessionId !== `testing_${event}_technique_receivePass` ||
      !finite(number) || !Number.isInteger(number) || number < 1 || number > 10 ||
      !stamp || typeof stamp !== 'object' || !('toMillis' in stamp) || typeof stamp.toMillis !== 'function') return null;
  const recordedAt = stamp.toMillis();
  if (!finite(recordedAt)) return null;

  const folder = `${player}/station-results/${sessionId}/${id}/`;
  const { videoStoragePath: path, videoGeneration, replayGeneration, replaySha256: sha256 } = data;
  const video = typeof videoGeneration === 'string' && videoGeneration && (path === folder + 'video.mov' || path === folder + 'video.mp4')
    ? { path, generation: videoGeneration, mime: path.endsWith('.mov') ? 'video/quicktime' : 'video/mp4' } : null;
  const replay = typeof replayGeneration === 'string' && replayGeneration && data.replayStoragePath === folder + 'replay.v1.json' &&
    typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256)
    ? { path: data.replayStoragePath, generation: replayGeneration, sha256 } : null;

  const { gateCrossingXM: x, passAccuracyPct: score } = data;
  const hit = typeof data.gateHit === 'boolean' ? data.gateHit : null;
  const expected = finite(x) && hit !== null ? gateScore(x, hit) : null;
  return {
    id, player, event, take, recordedAt, number, video, replay,
    interval: measurement(data.firstTouchToPassS), speed: measurement(data.passSpeedMps),
    hit: x === undefined || expected !== null ? hit : null,
    crossingX: expected !== null && finite(x) ? x : null,
    accuracy: expected !== null && finite(score) && Math.abs(score - expected) < .0001 ? expected : null,
  };
}

export async function replayHash(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

type Point = NonNullable<PassTrack['gate']>;
type Sample = { t: number; segment: number };
type Replay = {
  schemaVersion: number; drillType: string; sourceTakeId: string; window: [number, number];
  pose: (Sample & { joints: Point[] })[]; points: (Sample & { position: Point; observed: boolean })[];
};
type Marks = {
  sourceTakeId: string; entry: number; strike: number; gate: number; manual: number[];
  gateCrossingXM?: number; passSpeedMps?: number; passAccuracyPct?: number; replaySha256?: string;
};

function readTrack(json: string, take: string): Replay | null {
  let r: Replay;
  try { r = JSON.parse(json); } catch { return null; }
  const ordered = (p: Sample, i: number, all: Sample[]) => finite(p?.t) && p.t >= 0 &&
    Number.isSafeInteger(p.segment) && p.segment >= 0 && (!i || all[i-1].t <= p.t);
  if (r?.schemaVersion !== 1 || r.drillType !== 'receivePass' || r.sourceTakeId !== take ||
      !Array.isArray(r.window) || r.window.length !== 2 || !r.window.every(finite) ||
      r.window[0] < 0 || r.window[1] <= r.window[0] || r.window[1] > 90 ||
      !Array.isArray(r.pose) || !r.pose.length || r.pose.length > 20000 || !r.pose.every(ordered) ||
      !r.pose.every(p => Array.isArray(p.joints) && p.joints.length === 17 && p.joints.every(point)) ||
      !Array.isArray(r.points) || r.points.length > 20000 || !r.points.every(ordered) ||
      !r.points.every(p => point(p.position) && typeof p.observed === 'boolean')) return null;
  return r;
}

function matches(m: Marks | undefined, r: Replay): m is Marks {
  return m?.sourceTakeId === r.sourceTakeId && m.entry === r.window[0] && m.gate === r.window[1] &&
    finite(m.strike) && m.entry < m.strike && m.strike < m.gate &&
    Array.isArray(m.manual) && m.manual.length === 2 && m.manual.every(finite) && m.manual[0] > 0 && m.manual[1] >= m.manual[0];
}

async function readReference(json: string, ref: Marks, row: PassRow) {
  const { gateCrossingXM: x, passAccuracyPct: score, sourceTakeId: take, replaySha256 } = ref;
  if (!validId(take) || take === row.take || row.crossingX === null || !finite(x) || !finite(score) || !replaySha256) return;
  const expected = gateScore(x, true);
  if (expected === null || Math.abs(score - expected) >= .0001) return;
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > 8 * 1024 * 1024 || await replayHash(bytes) !== replaySha256) return;
  const track = readTrack(json, take);
  if (track && matches(ref, track)) return { track, ref, x, score, mirrored: (row.crossingX < 0) !== (x < 0) };
}

export async function passSample(row: PassRow, replay: string, review?: { context: string; reference: string }): Promise<PassSampleData | null> {
  // The storage reader has already verified the athlete's bytes and generation.
  const player = readTrack(replay, row.take);
  if (!player) return null;
  let context: { player: Marks; reference: Marks } | undefined;
  if (review) {
    try { context = JSON.parse(review.context); } catch { /* The reviewed pass can still play solo. */ }
  }
  const marks = matches(context?.player, player) ? context.player : undefined;
  const d1 = marks && context?.reference && review ? await readReference(review.reference, context.reference, row) : undefined;
  const [start, gate] = player.window;
  const first = marks ? Math.max(0, start - .75) : start;
  const otherGate = d1 ? d1.ref.gate + (start - d1.ref.entry) : gate;
  const end = Math.max(gate, otherGate);
  const frames = new Set(player.pose.map(p => p.t).filter(t => first <= t && t <= end));
  frames.add(start).add(gate).add(otherGate);
  const times = [...frames].sort((a, b) => a - b), audit = times.indexOf(start);

  function sample(r: Replay, m: Marks | undefined, x: number | null, speed: number | null, accuracy: number | null, mirrored = false) {
    const offset = start - r.window[0];
    const transform = ([x, y, z]: Point): Point => [mirrored ? -x : x, y, z];
    const order = [0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15];
    const track: PassTrack = {
      times, audit, trial: true, gate: m && x !== null ? transform([x, 4, .11]) : null,
      pose: r.pose.map(({ t, segment, joints }) => ({ t: t + offset, segment, planted: [],
        joints: mirrored ? order.map(i => transform(joints[i])) : joints })),
      ball: r.points.map(({ t, segment, position }, i) => ({ t: t + offset, segment, point: transform(position),
        gap: i > 0 && t - r.points[i-1].t > .06 })),
    };
    const metrics = { speed: speed ?? undefined, accuracy: accuracy ?? undefined,
      time: m && m.gate - m.entry, control: m && m.strike - m.entry, flight: m && m.gate - m.strike };
    return { track, metrics, side: x === null ? 'Unknown' : x < 0 ? 'Left' : 'Right',
      manual: m?.manual.map(t => t.toFixed(2)).join('–') };
  }

  const rep = sample(player, marks, row.crossingX, row.speed, row.accuracy);
  const result: PassSampleData = { ...rep, title: 'Solo replay', time: value(rep.metrics.time, 's') };
  if (d1) {
    const ghost = sample(d1.track, d1.ref, d1.x, measurement(d1.ref.passSpeedMps), d1.score, d1.mirrored);
    const aroundEntry = Array.from({ length: 49 }, (_, i) => start + (i - 24) / 60);
    const a = { ...rep.track, times: aroundEntry }, b = { ...ghost.track, times: aroundEntry };
    const gaps = aroundEntry.map((_, i) => hipGap(passFrame(a, i).joints, passFrame(b, i).joints)).filter(finite);
    const mean = gaps.length >= 30 ? gaps.reduce((sum, x) => sum + x, 0) / gaps.length : null;
    result.title = 'Compare with D1';
    result.reference = { ...ghost, mirrored: d1.mirrored, mean };
  }
  return result;
}
