import { linkedTrial, type AttemptProfile } from './peer-medians';
import { hipGap, passFrame, point, value, type PassSampleData, type PassTrack, type Shot, type Strike } from './pass-scene';
import { loadMovement, validPhase, type Phase, type Quality, type Touch } from './movement';

export type TechniqueRow = Quality & {
  id: string; player: string; event: string; take: string; recordedAt: number; number: number;
  video: { path: string; generation: string; mime: string } | null;
  replay: { path: string; generation: string; sha256: string } | null;
  interval: number | null; speed: number | null; accuracy: number | null; crossingX: number | null; hit: boolean | null;
  drill: 'passing' | 'dribbling' | 'shooting' | 'mastery'; touchCount: number | null; courseTime: number | null; efficiency: number | null;
  isGoal: boolean | null; shotScore: number | null; dribbleStart?: 'standing' | 'fed';
  profile?: { path: string; generation: string; sha256: string; slot: string; number: number };
  mastery?: { code: string; title: string; count: number; seconds: number; rate: number; unit: string };
};

const masteryDrills = new Map<string, [string, string]>([
  ['BM-001', ['Toe Taps', 'touches']], ['BM-002', ['Foundations', 'reps']],
  ['BM-003', ['Sole Rolls', 'rolls']], ['BM-004', ['Outside Circles', 'circles']],
  ['BM-006', ['Pull-Push', 'reps']], ['BM-007', ['V-Pull', 'reps']], ['BM-008', ['L-Drag', 'reps']],
]);

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const measurement = (v: unknown) => finite(v) && v >= 0 ? v : null;
const percentage = (v: unknown) => finite(v) && v >= 0 && v <= 100 ? v : null;
const validGeneration = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9][0-9]{0,19}$/.test(v) && BigInt(v) <= 0xffffffffffffffffn;
const validId = (v: unknown): v is string => typeof v === 'string' && !!v && !v.includes('/') && v !== '.' && v !== '..';

function gateScore(x: number, hit: boolean) {
  const d = Math.abs(Math.abs(x) - 1.25);
  if (Math.abs(d - .39) <= 1e-9 || (d < .39) !== hit) return null;
  return Math.max(0, 100 - 80 * d - (hit ? 0 : 50));
}

export function techniqueRow(player: string, id: string, data: Record<string, unknown>): TechniqueRow | null {
  const { sourceTakeId: take, testingEventId: event, repNumber: number, sessionId, recordedAt: stamp, drillType } = data;
  if (typeof drillType !== 'string') return null;
  const mastery = masteryDrills.get(drillType);
  const station = mastery ? 'ballMastery' : 'technique';
  const status = data.resultStatus as { duplicate?: unknown } | undefined;
  if (!validId(player) || !validId(id) || !validId(take) || !validId(event) || data.playerDocId !== player ||
      data.stationType !== station || data.stationId !== station ||
      (!mastery && drillType !== 'receivePass' && drillType !== 'receiveTurn' && drillType !== 'finishPass') ||
      data.algorithmVersion !== (mastery ? 'mastery-v1' : 'technique-v1') || data.stationSchemaVersion !== 1 ||
      data.reviewStatus !== 'reviewed' || data.processingStatus !== 'completed' || data.resultsValid !== true ||
      data.failedAttempt === true || status?.duplicate === true || sessionId !== `testing_${event}_${station}_${drillType}` ||
      !finite(number) || !Number.isInteger(number) || number < 1 || number > 10 ||
      !stamp || typeof stamp !== 'object' || !('toMillis' in stamp) || typeof stamp.toMillis !== 'function') return null;
  const recordedAt = stamp.toMillis();
  if (!finite(recordedAt)) return null;

  const folder = `${player}/station-results/${sessionId}/${id}/`;
  const { videoStoragePath: path, videoGeneration, replayGeneration, replaySha256: sha256 } = data;
  const video = validGeneration(videoGeneration) && (path === folder + 'video.mov' || path === folder + 'video.mp4')
    ? { path, generation: videoGeneration, mime: path.endsWith('.mov') ? 'video/quicktime' : 'video/mp4' } : null;
  const replay = validGeneration(replayGeneration) && data.replayStoragePath === folder + 'replay.v1.json' &&
    typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256)
    ? { path: data.replayStoragePath, generation: replayGeneration, sha256 } : null;

  const common = { id, player, event, take, recordedAt, number, video, replay, isGoal: null, shotScore: null };
  if (mastery) {
    const [title, unit] = mastery;
    const { masteryCount: count, masteryDurationS: seconds, masteryRatePerS: reported } = data;
    if (data.masteryUnit !== unit || !finite(count) || !Number.isSafeInteger(count) || count < 0 ||
        !finite(seconds) || seconds <= 0) return null;
    const rate = count / seconds;
    if (!finite(rate) || ('masteryRatePerS' in data && (!finite(reported) || reported < 0 || Math.abs(reported - rate) >= .0001))) return null;
    return {
      ...common, drill: 'mastery', mastery: { code: drillType, title, unit, count, seconds, rate }, replay: null,
      touchCount: null, courseTime: null, efficiency: null, interval: null, crossingX: null, hit: null, speed: null, accuracy: null,
    };
  }
  const { profileStoragePath, profileGeneration: generation, profileSha256: hash, profileSlot: slot, profileRepNumber: index } = data;
  const profile = profileStoragePath === `${player}/station-results/${event}/profile.v1.json` &&
    validGeneration(generation) &&
    typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) && typeof slot === 'string' && /^P[0-9]{1,4}$/.test(slot) &&
    finite(index) && Number.isSafeInteger(index) && index > 0
    ? { path: profileStoragePath, generation, sha256: hash, slot, number: index } : undefined;
  const technique = { ...common, profile,
    bodyCoveragePct: percentage(data.bodyCoveragePct), ballCoveragePct: percentage(data.ballCoveragePct),
    longestBallGapS: measurement(data.longestBallGapS), medianComHeightCm: measurement(data.medianComHeightCm) };
  if (drillType === 'finishPass') {
    return {
      ...technique, drill: 'shooting', touchCount: null, courseTime: null, efficiency: null, interval: null, crossingX: null, hit: null,
      speed: measurement(data.shotSpeedMps), isGoal: typeof data.isGoal === 'boolean' ? data.isGoal : null,
      accuracy: percentage(data.shotAccuracyPct), shotScore: percentage(data.shotScorePct),
    };
  }
  if (drillType === 'receiveTurn') {
    const { touchCount, courseTimeS, pathEfficiencyPct: efficiency, bodyCoveragePct: coverage } = data;
    const courseTime = finite(courseTimeS) && courseTimeS > 0 ? courseTimeS : null;
    return {
      ...technique, drill: 'dribbling', interval: null, accuracy: null, crossingX: null, hit: null,
      speed: measurement(data.dribbleSpeedMps), courseTime,
      dribbleStart: courseTime !== null && (data.dribbleStart === 'standing' || data.dribbleStart === 'fed')
        ? data.dribbleStart : undefined,
      touchCount: finite(touchCount) && Number.isInteger(touchCount) && touchCount >= 0 && touchCount <= 20000 ? touchCount : null,
      efficiency: courseTime !== null && finite(coverage) && coverage >= 92 && coverage <= 100 &&
        finite(efficiency) && efficiency > 0 && efficiency <= 100 ? efficiency : null,
    };
  }
  const { gateCrossingXM: x, passAccuracyPct: score } = data;
  const hit = typeof data.gateHit === 'boolean' ? data.gateHit : null;
  const expected = finite(x) && hit !== null ? gateScore(x, hit) : null;
  return {
    ...technique, drill: 'passing', touchCount: null, courseTime: null, efficiency: null,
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
  motion: { t: number; speed?: number }[];
  touches: Touch[]; phases?: Phase[];
};
type Marks = {
  sourceTakeId: string; entry: number; strike: number; gate: number; manual: number[];
  gateCrossingXM?: number; passSpeedMps?: number; passAccuracyPct?: number; replaySha256?: string;
};

type Run = {
  sourceTakeId: string; entry: number; middle: number; outer: number; finish: number; outerX: number;
  replaySha256: string; touchCount: number; dribbleSpeedMps?: number;
};

function readTrack(input: string | Replay, take: string, drill: TechniqueRow['drill']): Replay | null {
  if (drill === 'mastery') return null;
  let r: Replay;
  try { r = typeof input === 'string' ? JSON.parse(input) : input; } catch { return null; }
  const ordered = (p: Sample, i: number, all: Sample[]) => finite(p?.t) && p.t >= 0 &&
    Number.isSafeInteger(p.segment) && p.segment >= 0 && (!i || all[i-1].t <= p.t);
  const drillType = { passing: 'receivePass', dribbling: 'receiveTurn', shooting: 'finishPass' }[drill];
  if (r?.schemaVersion !== 1 || r.drillType !== drillType || r.sourceTakeId !== take ||
      !Array.isArray(r.window) || r.window.length !== 2 || !r.window.every(finite) ||
      r.window[0] < 0 || r.window[1] <= r.window[0] || r.window[1] > 90 ||
      !Array.isArray(r.pose) || !r.pose.length || r.pose.length > 20000 || !r.pose.every(ordered) ||
      !r.pose.every(p => Array.isArray(p.joints) && p.joints.length === 17 && p.joints.every(point)) ||
      !Array.isArray(r.points) || r.points.length > 20000 || !r.points.every(ordered) ||
      !r.points.every(p => point(p.position) && typeof p.observed === 'boolean') ||
      !Array.isArray(r.motion) || r.motion.length > 20000 || !r.motion.every((p, i) => finite(p?.t) && p.t >= 0 &&
        (!i || r.motion[i - 1].t <= p.t) && (p.speed == null || finite(p.speed))) ||
      (r.phases != null && (!Array.isArray(r.phases) || r.phases.length > 20000 || !r.phases.every(validPhase))) ||
      !Array.isArray(r.touches) || r.touches.length > 20000 || !r.touches.every(p => finite(p?.t) && p.t >= 0 &&
        typeof p.kind === 'string' && (p.distanceCm == null || measurement(p.distanceCm) != null))) return null;
  return r;
}

function trackedImpact({ touches, window, pose, points }: Replay) {
  const shots = touches.filter(p => p.kind === 'shot' || p.kind === 'strike');
  if (shots.length !== 1) return;
  const { t, side, ball, uncertain } = shots[0];
  if ((uncertain != null && uncertain !== false) || !point(ball) ||
      t < window[0] || t > window[1] || !pose.some(p => Math.abs(p.t - t) < .018)) return;
  const center = ballAt(points, t);
  // The reviewed contact and tracked center can differ by a millimeter from rounding.
  if (!center || Math.hypot(...center.map((v, k) => v - ball[k])) > .001) return;
  return { t, side, ball: center };
}

function supportedStrike(replay: Replay): Strike | undefined {
  const impact = trackedImpact(replay);
  if (impact && (impact.side === 'left' || impact.side === 'right')) return { ...impact, side: impact.side };
}

function ballAt(points: Replay['points'], t: number) {
  const i = points.findIndex(p => p.t >= t);
  if (i < 0) return;
  const b = points[i];
  let center = b.position;
  if (b.t === t) {
    if (points[i+1]?.t === t) return;
  } else {
    const a = points[i-1];
    if (!a || a.segment !== b.segment || b.t - a.t > .06) return;
    const fraction = (t - a.t) / (b.t - a.t);
    center = a.position.map((v, k) => v + (b.position[k] - v) * fraction) as Point;
  }
  return center;
}

type Notes = Marks | Run | Shot;
type Review = {
  pass?: Marks; run?: Run; shot?: Shot; strike?: Strike;
  entry?: number; release?: number; lapTime?: number; touchCount?: number;
};

function checked(m: Notes | undefined, r: Replay, hash?: string, count: number | null = r.touches.length): Review {
  if (r.drillType === 'finishPass') {
    const strike = supportedStrike(r);
    if (m?.sourceTakeId === r.sourceTakeId && 'line' in m && hash && m.replaySha256 === hash &&
        m.line === r.window[1] && point(m.cross) && Array.isArray(m.goal) && m.goal.length === 4 && m.goal.every(point) &&
        (m.isGoal == null || typeof m.isGoal === 'boolean') && measurement(m.shotSpeedMps ?? 0) !== null &&
        percentage(m.shotAccuracyPct ?? 0) !== null && percentage(m.shotScorePct ?? 0) !== null) return { strike, shot: m };
    return { strike };
  }
  if (!m || m.sourceTakeId !== r.sourceTakeId || !('entry' in m) || m.entry !== r.window[0]) return {};
  if (r.drillType === 'receiveTurn') {
    if ('finish' in m && hash && m.replaySha256 === hash && m.finish === r.window[1] &&
        finite(m.middle) && finite(m.outer) && m.entry < m.middle && m.middle < m.outer && m.outer < m.finish &&
        finite(m.outerX) && Math.abs(m.outerX) > .75 && Math.abs(m.outerX) < 1.75 &&
        m.touchCount === count && count === r.touches.length) {
      return { run: m };
    }
  } else if ('gate' in m && m.gate === r.window[1] && finite(m.strike) && m.entry < m.strike && m.strike < m.gate &&
      Array.isArray(m.manual) && m.manual.length === 2 && m.manual.every(finite) && m.manual[0] > 0 && m.manual[1] >= m.manual[0]) {
    return { pass: m };
  }
  return {};
}

async function readReference(json: string, ref: Notes, row: TechniqueRow, player: Review) {
  const { sourceTakeId: take, replaySha256 } = ref;
  if (!validId(take) || take === row.take || !replaySha256 || !json) return;
  const playerX = player.run?.outerX ?? row.crossingX;
  if (row.drill === 'shooting') {
    if (!player.shot || !player.strike) return;
  } else if (playerX === null || (!player.run && !player.pass)) return;
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > 8 * 1024 * 1024 || await replayHash(bytes) !== replaySha256) return;
  const track = readTrack(json, take, row.drill);
  if (!track) return;
  const review = checked(ref, track, replaySha256);
  const { pass, run, shot, strike } = review;
  if (shot && strike && player.strike) {
    return { track, review, x: null, score: shot.shotAccuracyPct ?? null, speed: shot.shotSpeedMps ?? null,
      mirrored: strike.side !== player.strike.side };
  }
  const x = run?.outerX ?? pass?.gateCrossingXM;
  if (!finite(x) || playerX === null) return;
  const score = pass?.passAccuracyPct ?? null;
  if (pass) {
    const expected = gateScore(x, true);
    if (expected === null || !finite(score) || Math.abs(score - expected) >= .0001) return;
  }
  return { track, review, x, score, speed: measurement(run?.dribbleSpeedMps ?? pass?.passSpeedMps), mirrored: (playerX < 0) !== (x < 0) };
}

// Expand only the selected trial from the compact profile. The athlete's pose
// and ball always come from the independently verified replay.
function profileTrial(trial: AttemptProfile['trial'], row: TechniqueRow, drillType: string) {
  const { pose, points, motion, touchTimes } = trial;
  if (!Array.isArray(pose) || !Array.isArray(points) || !points.length ||
      pose.length > 20000 || points.length > 20000 ||
      !pose.every(q => Array.isArray(q) && q.length >= 3) ||
      !points.every(q => Array.isArray(q) && q.length === 6 && q.every(finite) &&
        Number.isSafeInteger(q[5]) && q[5] >= 0)) return;
  const times: number[] = Array.isArray(touchTimes) && touchTimes.length <= 20000 &&
    (trial.touchCount == null || trial.touchCount === touchTimes.length) &&
    touchTimes.every((t, i) => finite(t) && (!i || touchTimes[i - 1] < t)) ? touchTimes : [];
  const take = 'trial-' + trial.rep;
  if (take === row.take) return;
  return readTrack({
    schemaVersion: 1, sourceTakeId: take, drillType,
    window: (trial.window ?? [0, trial.duration]) as Replay['window'],
    pose: pose.map(([t, joints, segment]) => ({ t, joints, segment })),
    points: points.map(([t, segment, x, y, z, flag]) => ({ t, segment, position: [x,y,z], observed: flag === 0 })),
    motion: Array.isArray(motion) && motion.length <= 20000
      ? motion.flatMap((frame, i) => finite(frame?.[9]) ? [{ t: i / 60, speed: frame[9] }] : []) : [],
    touches: times.map(t => ({ t, kind: 'touch' })),
  }, take, row.drill);
}

function profileEntry(r: AttemptProfile['attempt'], replay: Replay) {
  const t = r.anchor ?? r.entry;
  if (r.standing || (r.mark != null && r.mark !== 'Entry') || (r.mark == null && r.entry == null) ||
      !finite(t) || (r.entry != null && r.entry !== t) || t < replay.window[0] || t >= replay.window[1] ||
      !replay.pose.some(p => Math.abs(p.t - t) <= .055)) return;
  return t;
}

function profileRun(r: AttemptProfile['attempt'], replay: Replay, entry: number, duration: number, replaySha256: string) {
  if (!finite(r.middleSplit) || !finite(r.turnSplit) || !finite(r.outerX) || !finite(r.finish) ||
      !(0 < r.middleSplit && r.middleSplit < r.turnSplit && entry + r.turnSplit < r.finish) ||
      Math.abs(r.finish - entry - duration) > .02 || r.finish > replay.window[1] + .02) return;
  return { sourceTakeId: replay.sourceTakeId, entry, middle: entry + r.middleSplit, outer: entry + r.turnSplit,
    finish: r.finish, outerX: r.outerX, replaySha256, touchCount: replay.touches.length };
}

function verifiedTrial(row: TechniqueRow, player: Replay, { attempt, trial }: AttemptProfile) {
  if (!row.profile || !row.replay || attempt.slot !== row.profile.slot || attempt.rep !== row.profile.number ||
      attempt.sourceTakeId !== row.take || attempt.noSync || attempt.weak ||
      trial.noSync || trial.weak || !Array.isArray(attempt.window) || attempt.window.length !== 2 ||
      attempt.window[0] !== player.window[0] || attempt.window[1] !== player.window[1]) return;
  return profileTrial(trial, row, player.drillType);
}

function trialStrike(trial: AttemptProfile['trial'], track: Replay): Strike | undefined {
  const t = trial.anchor, side = trial.strikeLeg, touch = track.touches.at(-1);
  if (trial.inferred || (trial.mark != null && trial.mark !== 'Strike') || !finite(t) ||
      (side !== 'left' && side !== 'right') || t < track.window[0] || t > track.window[1] ||
      !touch || Math.abs(touch.t - t) > .018 || !track.pose.some(p => Math.abs(p.t - t) < .018)) return;
  const ball = ballAt(track.points, t);
  if (ball) return { t, side, ball };
}

function profileComparison(row: TechniqueRow, player: Replay, { attempt, trial }: AttemptProfile, track: Replay) {
  if (!row.profile || !row.replay || attempt.releaseSync) return;
  const marks: Review = {}, review: Review = {};
  let mirrored = false, x: number | null = null, score: number | null = null;
  let speed = measurement(trial.speed);
  if (row.drill === 'shooting') {
    const strike = supportedStrike(player), other = trialStrike(trial, track);
    if (!strike || !other || attempt.inferred || attempt.strikeLeg !== strike.side ||
        (attempt.mark != null && attempt.mark !== 'Strike') ||
        !finite(attempt.anchor) || Math.abs(attempt.anchor - strike.t) > .018) return;
    marks.strike = strike;
    review.strike = other;
    mirrored = other.side !== strike.side;
    score = percentage(trial.accuracy);
    if (point(trial.cross) && Array.isArray(trial.goal) && trial.goal.length === 4 && trial.goal.every(point)) {
      review.shot = { sourceTakeId: track.sourceTakeId, replaySha256: row.profile.sha256,
        line: track.window[1], goal: trial.goal, cross: trial.cross,
        isGoal: trial.result === 'Goal' ? true : trial.result === 'Miss' ? false : undefined,
        shotScorePct: percentage(trial.rating) ?? undefined };
    }
  } else {
    marks.entry = profileEntry(attempt, player);
    review.entry = profileEntry(trial, track);
    if (marks.entry == null || review.entry == null) return;
    if (row.drill === 'passing') {
      if (row.crossingX == null || (attempt.gateX != null && attempt.gateX !== row.crossingX) || !finite(trial.gateX)) return;
      x = trial.gateX;
      const hit = trial.result === 'Gate' || trial.result === 'Gate only' ||
        (trial.result == null && trial.clean === true && finite(trial.clearance) && trial.clearance > 0);
      score = hit ? gateScore(x, true) : null;
      if (score == null) return;
      mirrored = row.crossingX * x < 0;
      review.release = measurement(trial.release) ?? undefined;
    } else {
      if (row.dribbleStart === 'standing' || attempt.courseOK === false || trial.courseOK === false ||
          !row.courseTime || !finite(attempt.lap) || Math.abs(row.courseTime - attempt.lap) > .001 ||
          attempt.lap > player.window[1] - marks.entry + .02 || !finite(trial.lap) ||
          trial.lap <= 0 || trial.lap > track.window[1] - review.entry + .02) return;
      const turn = (r: typeof trial) => {
        if (r.outerX == null) return r.side;
        if (!finite(r.outerX) || Math.abs(r.outerX) <= .75 || Math.abs(r.outerX) >= 1.75) return;
        const side = Math.sign(r.outerX);
        return r.side == null || r.side === side ? side : undefined;
      };
      const a = turn(attempt), b = turn(trial);
      if ((a !== 1 && a !== -1) || (b !== 1 && b !== -1)) return;
      mirrored = a !== b;
      x = finite(trial.outerX) ? trial.outerX : null;
      speed = Array.isArray(trial.stats) ? measurement(trial.stats[1]) : null;
      review.lapTime = trial.lap;
      marks.lapTime = row.courseTime;
      if (track.touches.length || trial.touchCount === 0) review.touchCount = track.touches.length;
      marks.run = profileRun(attempt, player, marks.entry, row.courseTime, row.replay.sha256);
      review.run = profileRun(trial, track, review.entry, trial.lap, row.profile.sha256);
    }
  }
  return { marks, d1: { track, review, x, score, speed, mirrored } };
}

type PreviewAlignment = {
  alignment: NonNullable<PassSampleData['ghostPreview']>['alignment'];
  mirrored: boolean; anchor: number; offset: number;
  impact?: { player: Point; trial: Point };
};

// The review bundle can explicitly pair a take with a D1 recording even when
// the entry is approximate, the course is incomplete or contact was inferred.
// These anchors only move a drawing. They never become Review marks or scores.
function previewAlignment(row: TechniqueRow, player: Replay, profile: AttemptProfile, track: Replay): PreviewAlignment | undefined {
  const { attempt, trial } = profile;
  const anchor = attempt.anchor;
  if (!linkedTrial(row.drill, profile) || trial.result !== 'Reference' || trial.clean !== true ||
      trial.inferred || trial.releaseSync || attempt.clean === false || !finite(anchor) ||
      anchor < player.window[0] || anchor >= player.window[1]) return;
  if (row.drill === 'shooting') {
    const hits = player.touches.filter(p => p.kind === 'shot' || p.kind === 'strike');
    const other = trialStrike(trial, track), leg = attempt.strikeLeg;
    if (!other || attempt.releaseSync || trial.mark !== 'Strike' || hits.length !== 1 ||
        (attempt.mark !== 'Ball + strike' && attempt.mark !== 'Ball + strike ~' && attempt.mark !== 'Strike') ||
        Math.abs(anchor - hits[0].t) > .018 || (leg != null && leg !== 'left' && leg !== 'right') ||
        (leg != null && hits[0].side != null && hits[0].side !== leg)) return;
    const contact = trackedImpact(player);
    // Without a supported ball position or known foot, retain the two
    // reviewed clocks only. Do not shift the ball or reflect the skeleton.
    if (!contact || !leg || attempt.mark === 'Ball + strike ~') {
      return { alignment: 'timing', anchor, offset: anchor - other.t, mirrored: false };
    }
    return { alignment: 'strike', anchor: contact.t, offset: contact.t - other.t, mirrored: leg !== other.side,
      impact: { player: contact.ball, trial: other.ball } };
  }

  const entry = profileEntry(trial, track);
  if (entry == null || attempt.standing || row.dribbleStart === 'standing') return;
  if (row.drill === 'passing' && row.crossingX != null && attempt.gateX != null && attempt.gateX !== row.crossingX) return;
  // The review viewer pairs a pass marked for release with the trial's
  // strike, never the trial entry. Keep that distinct from a measured pass.
  if (attempt.releaseSync) {
    const strike = trial.strike;
    if (row.drill !== 'passing' || attempt.releaseSync !== true || attempt.mark !== '~Strike' ||
        !finite(strike) || strike <= entry || strike > track.window[1] ||
        !player.touches.some(p => Math.abs(p.t - anchor) <= .018) ||
        !track.touches.some(p => Math.abs(p.t - strike) <= .018)) return;
    return { alignment: 'timing', anchor, offset: anchor - strike, mirrored: false };
  }
  // Some passing reviews store first control and the sync anchor separately.
  // Respect the sync clock only when both events have recording support.
  if (row.drill === 'passing' && attempt.mark === 'Entry' && attempt.entry !== anchor) {
    const control = attempt.entry;
    if (!finite(control) || control < player.window[0] || control >= player.window[1] ||
        !player.points.some(p => Math.abs(p.t - control) <= .018) ||
        !player.pose.some(p => Math.abs(p.t - control) <= .055) ||
        !player.pose.some(p => Math.abs(p.t - anchor) <= .055)) return;
    return { alignment: 'timing', anchor, offset: anchor - entry, mirrored: false };
  }
  if (attempt.mark !== 'Entry ~' && attempt.mark !== '~Entry' && profileEntry(attempt, player) == null) return;
  const side = (x: unknown) => finite(x) && Math.abs(x) > .75 && Math.abs(x) < 1.75 ? Math.sign(x) : undefined;
  let a: unknown, b: unknown;
  if (row.drill === 'passing') {
    a = row.crossingX != null ? side(attempt.gateX) : undefined;
    b = side(trial.gateX);
  } else {
    a = side(attempt.outerX) ?? attempt.side;
    b = side(trial.outerX) ?? trial.side;
    if (trial.courseOK === false || (attempt.side != null && attempt.side !== a) ||
        (trial.side != null && trial.side !== b) || (attempt.lap != null &&
          (!finite(attempt.lap) || !row.courseTime || Math.abs(attempt.lap - row.courseTime) > .001))) return;
  }
  // A clipped run may begin before the first pose. Preserve the missing
  // frames and only show a timing comparison in the recorded orientation.
  if (!player.pose.some(p => Math.abs(p.t - anchor) <= .055)) {
    return { alignment: anchor === player.window[0] ? 'start' : 'timing', anchor, offset: anchor - entry, mirrored: false };
  }
  // With no reliable turn or gate side, keep the original orientation.
  return { alignment: 'entry', anchor, offset: anchor - entry,
    mirrored: (a === 1 || a === -1) && (b === 1 || b === -1) && a !== b };
}

// Require the two source recordings to have actual pose data in common.
// Check the ordered samples without filling gaps or allocating extra frames.
function posesOverlap(player: Replay, trial: Replay, offset: number) {
  let i = 0;
  return player.pose.some(({ t }) => {
    if (t < player.window[0] || t > player.window[1]) return false;
    while (i < trial.pose.length && trial.pose[i].t + offset < t - .018) i++;
    return i < trial.pose.length && trial.pose[i].t + offset <= t + .018;
  });
}

// Only protect recorded contacts from display smoothing. In a clipped take
// these can be a subset of the touches and must never replace a count.
function contactTimes({ touches, window }: Replay, offset: number) {
  if (!touches.length || !touches.every(({ t }, i) => !i || touches[i - 1].t < t)) return;
  const contacts = touches.filter(({ kind, t, uncertain }) =>
    (uncertain == null || uncertain === false) && t >= window[0] && t <= window[1] &&
    ['receive', 'touch', 'pass', 'strike', 'shot'].includes(kind));
  if (contacts.length) return contacts.map(({ t }) => t + offset);
}

export async function techniqueSample(row: TechniqueRow, replay: string,
  review?: { context: string; reference: string; movement?: string }, profile?: AttemptProfile): Promise<PassSampleData | null> {
  // The storage reader has already verified the athlete's bytes and generation.
  const player = readTrack(replay, row.take, row.drill);
  if (!player) return null;
  let context: { player: Notes; reference: Notes } | undefined;
  if (review) {
    try { context = JSON.parse(review.context); } catch { /* The verified recording can still play solo. */ }
  }
  const trial = profile && verifiedTrial(row, player, profile);
  const pair = profile && trial && profileComparison(row, player, profile, trial);
  const marks = pair?.marks ?? checked(context?.player, player, row.replay?.sha256, row.touchCount);
  const x = marks.run?.outerX ?? row.crossingX;
  const d1 = pair?.d1 ?? (context?.reference && review ? await readReference(review.reference, context.reference, row, marks) : undefined);
  const [start, gate] = player.window;
  const focus = marks.strike?.t ?? marks.entry ?? start;
  const first = marks.pass ? Math.max(0, start - .75) : start;
  const offsetD1 = d1 ? focus - (d1.review.strike?.t ?? d1.review.entry ?? d1.track.window[0]) : 0;
  const otherGate = d1 ? d1.track.window[1] + offsetD1 : gate;
  const end = Math.max(gate, otherGate);
  // The pose clock is rounded to five decimal places. Keep a single stop at impact.
  const frames = new Set(player.pose.map(p => p.t).filter(t =>
    first <= t && t <= end && (!marks.strike || Math.abs(t - focus) > .000005)));
  frames.add(start).add(gate).add(end).add(focus);
  if (marks.run) frames.add(marks.run.middle).add(marks.run.outer).add(marks.run.finish);
  const times: number[] = [];
  for (const t of [...frames].sort((a, b) => a - b)) {
    // Keep elapsed time moving across gaps in the pose track.
    if (row.drill !== 'passing') {
      while (times.length && t - times[times.length - 1] > .03) times.push(times[times.length - 1] + 1 / 60);
    }
    times.push(t);
  }

  const dribbling = row.drill === 'dribbling';
  function project(r: Replay, offset: number, mirrored: boolean, gateX: number | null, impact?: PreviewAlignment['impact']) {
    const flip = (x: number) => mirrored ? -x : x;
    const [dx, dy, dz] = impact ? [
      impact.player[0] - flip(impact.trial[0]), impact.player[1] - impact.trial[1], impact.player[2] - impact.trial[2],
    ] : [0, 0, 0];
    const transform = ([x, y, z]: Point): Point => [flip(x) + dx, y + dy, z + dz];
    const order = [0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15];
    const track: PassTrack = {
      times, audit: times.indexOf(focus), trial: true, gate: gateX !== null ? transform([gateX, 4, .11]) : null,
      contactTimes: contactTimes(r, offset),
      pose: r.pose.map(({ t, segment, joints }) => ({ t: t + offset, segment, planted: [],
        joints: mirrored ? order.map(i => transform(joints[i])) : impact ? joints.map(transform) : joints })),
      ball: r.points.map(({ t, segment, position, observed }, i) => ({ t: t + offset, segment, point: transform(position), observed,
        gap: i > 0 && (t - r.points[i-1].t > .06 || (dribbling && (!observed || !r.points[i-1].observed))) })),
    };
    if (row.drill === 'shooting') track.shooting = true;
    return track;
  }

  function sample(r: Replay, notes: Review, x: number | null, speed: number | null, accuracy: number | null, mirrored = false) {
    const { pass, run, shot, strike, release, entry, lapTime } = notes;
    const reference = r !== player;
    const offset = reference ? offsetD1 : 0, runStart = (entry ?? r.window[0]) + offset;
    const finish = run ? run.finish + offset : lapTime ? runStart + lapTime : r.window[1] + offset;
    const track = project(r, offset, mirrored, pass || run || entry != null ? x : null,
      reference && marks.strike && strike ? { player: marks.strike.ball, trial: strike.ball } : undefined);
    if (shot && !reference) {
      track.gate = shot.cross;
      track.goal = shot.goal;
    }
    if (dribbling) {
      const motion = r.motion.every(({ t }, i) => !i || r.motion[i-1].t < t)
        ? r.motion.map(({ t, speed }) => ({ t: t + offset, speed })) : [];
      const count = reference ? (entry != null ? notes.touchCount : run?.touchCount) : row.touchCount;
      const touches = r.touches.length === count && r.touches.every(({ t, kind }, i) =>
        kind === 'touch' && r.window[0] <= t && t <= r.window[1] && (!i || r.touches[i-1].t < t))
        ? r.touches.map(p => p.t + offset) : undefined;
      track.run = { start: runStart, finish, motion, touches };
    }
    const lap = run && { start: runStart, middle: run.middle + offset, outer: run.outer + offset, finish, touches: track.run?.touches };
    const metrics = { speed: speed ?? undefined, accuracy: accuracy ?? undefined,
      time: lapTime ?? (run ? finish - runStart : pass && pass.gate - pass.entry), clearance: run && Math.abs(run.outerX) - .75 - .11,
      control: pass && pass.strike - pass.entry, flight: pass && pass.gate - pass.strike };
    const movement = loadMovement(r, reference ? undefined : row, review?.movement,
      reference ? context?.reference?.replaySha256 : row.replay?.sha256);
    return { track, metrics, lap, shot, strike, movement, side: x === null ? 'Unknown' : x < 0 ? 'Left' : 'Right',
      manual: release?.toFixed(2) ?? pass?.manual.map(t => t.toFixed(2)).join('–') };
  }

  const rep = sample(player, marks, x, row.speed, row.accuracy);
  const result: PassSampleData = { ...rep, title: 'Solo replay', time: value(rep.metrics.time, 's') };
  if (d1) {
    const ghost = sample(d1.track, d1.review, d1.x, d1.speed, d1.score, d1.mirrored);
    result.title = 'Compare with D1';
    result.reference = { ...ghost, mirrored: d1.mirrored, mean: null };
    if (!ghost.strike) {
      const aroundEntry = Array.from({ length: 49 }, (_, i) => focus + (i - 24) / 60);
      const a = { ...rep.track, times: aroundEntry }, b = { ...ghost.track, times: aroundEntry };
      const gaps = aroundEntry.map((_, i) => hipGap(passFrame(a, i).joints, passFrame(b, i).joints)).filter(finite);
      if (gaps.length >= 30) result.reference.mean = gaps.reduce((sum, x) => sum + x, 0) / gaps.length;
    }
  } else if (profile && trial) {
    const preview = previewAlignment(row, player, profile, trial);
    if (preview && posesOverlap(player, trial, preview.offset)) {
      const { offset, mirrored, alignment, impact, anchor } = preview;
      const track = project(trial, offset, mirrored, null, impact);
      // Keep the same observed-only dribble rule without fabricating a lap.
      // project() has already marked the next observed point after each gap.
      if (dribbling) track.ball = track.ball.filter(p => p.observed);
      track.audit = times.reduce((i, t, j) => Math.abs(t - anchor) < Math.abs(times[i] - anchor) ? j : i, 0);
      result.ghostPreview = { track, mirrored, alignment };
    }
  }
  return result;
}
