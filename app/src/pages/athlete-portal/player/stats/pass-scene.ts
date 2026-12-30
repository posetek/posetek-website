import { cameraFraming } from './replay-motion';
import type { Movement } from './movement';

// Both sample formats use camera A’s clock. Normalize to meters before drawing.
export type Point = [number, number, number];
type Pose = { t: number; joints: Point[]; segment: number; planted: number[] };
type Ball = { t: number; point: Point; segment: number; gap: boolean; observed?: boolean };
export type PassTrack = {
  times: number[]; audit: number; pose: Pose[]; ball: Ball[]; gate: Point | null; trial?: boolean;
  contactTimes?: number[];
  run?: { start: number; finish: number; motion: { t: number; speed?: number }[]; touches?: number[] };
  shooting?: boolean; goal?: Point[];
};
type Drill = 'Pass' | 'Dribble';
type Checkpoint = { t: number };
export const splits = [['middle', 'Middle gate'], ['outer', 'Outer gate'], ['finish', 'Back to center']] as const;
export type Lap = { start: number; middle: number; outer: number; finish: number; touches?: number[] };
type Measurements = { accuracy?: number; time?: number; control?: number; flight?: number; speed?: number; clearance?: number };
export type Strike = { t: number; side: 'left' | 'right'; ball: Point };
export type Shot = {
  sourceTakeId: string; replaySha256: string; line: number; goal: Point[]; cross: Point;
  isGoal?: boolean; shotSpeedMps?: number; shotAccuracyPct?: number; shotScorePct?: number;
};
type Result = {
  track: PassTrack | null; side: string; metrics: Measurements; lap?: Lap; manual?: string; strike?: Strike; shot?: Shot;
  movement?: Movement;
};
export type PassSampleData = Result & {
  // A visual alignment is never evidence for a measured gap, split or coaching cue.
  ghostPreview?: { track: PassTrack; mirrored: boolean; alignment: 'entry' | 'strike' | 'start' | 'timing' };
  title: string; time: string; reference?: Result & { track: PassTrack; mirrored: boolean; mean: number | null };
};

export const point = (v: unknown): v is Point => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
export const value = (n: unknown, unit: string) => typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) + ' ' + unit : '—';

function readLap(start: number, middle: number, outer: number, finish: number, times?: number[], count?: number): Lap | undefined {
  if (![start, middle, outer, finish].every(Number.isFinite) || !(start < middle && middle < outer && outer < finish)) return;
  const touches = Array.isArray(times) && times.length === count &&
    times.every((t, i) => Number.isFinite(t) && (!i || times[i-1] < t)) ? times : undefined;
  return { start, middle, outer, finish, touches };
}

export function liveTouches(lap: Pick<Lap, 'touches'>, time: number) {
  if (!lap.touches) return '—';
  return lap.touches.filter(t => t <= time).length + ' / ' + lap.touches.length;
}

export function liveCount(track: PassTrack, time: number) {
  return track.run ? liveTouches(track.run, time) : '—';
}

export function liveSpeed({ run }: PassTrack, time: number) {
  if (!run || time < run.start || time > run.finish || !run.motion.length) return null;
  const nearest = run.motion.reduce((a, b) => Math.abs(a.t - time) <= Math.abs(b.t - time) ? a : b);
  return Math.abs(nearest.t - time) <= 1 / 60 && nearest.speed != null && nearest.speed >= 0 && nearest.speed <= 10
    ? nearest.speed : null;
}

// Replace the next sample with the checkpoint so a jump shows the exact lap time.
function applySplits(times: number[], lap: Lap) {
  for (const mark of [lap.middle, lap.outer, lap.finish]) {
    const i = times.findIndex(t => t >= mark);
    if (i >= 0) times[i] = mark;
  }
}

export function parseSolo(json: string, drill: Drill = 'Pass') {
  let rep: {
    id: number | string; drill: string; stats: { zoneSeconds?: number; speed?: number; touches?: number;
      course?: { standing: boolean; start: Checkpoint; middle: Checkpoint; outer: Checkpoint; finish: Checkpoint; touches?: number[] } };
    cross?: { t: number; position: Point; label: string; margin: number };
    stamps: number[][]; pose: unknown[]; ball: unknown[]; audit: number;
  };
  try { rep = JSON.parse(json); } catch { return null; }
  const standing = drill === 'Dribble';
  if (rep?.drill !== drill || rep.id !== (standing ? 'lap' : 2) || !rep.stats) return null;
  const course = rep.stats.course;
  const lap = standing && course?.standing === true ? readLap(course.start?.t, course.middle?.t, course.outer?.t,
    course.finish?.t, course.touches, rep.stats.touches) : undefined;
  if (standing && !lap) return null;
  const total = lap ? lap.finish - lap.start : rep.stats.zoneSeconds;
  const time = value(total, 's'), speed = value(rep.stats.speed, 'm/s');
  const gate = point(rep.cross?.position) ? rep.cross.position : null;
  const side = standing ? 'Standing start' : typeof rep.cross?.label === 'string' ? rep.cross.label : 'Gate';
  const clearance = value(rep.cross?.margin, 'm');
  function readTrack(): PassTrack | null {
    if (!Array.isArray(rep.stamps) || !Array.isArray(rep.pose) || !Array.isArray(rep.ball)) return null;
    const times = rep.stamps.map((row: number[]) => row?.[2]);
    if (times.length < 2 || !times.every((t: number, i: number) => Number.isFinite(t) && (!i || times[i-1] < t))) return null;
    const pose: Pose[] = [], ball: Ball[] = [];
    for (const row of rep.pose) {
      if (!Array.isArray(row)) return null;
      const [t, xyz, , , segment, planted] = row;
      if (!Number.isFinite(t) || !Array.isArray(xyz) || xyz.length !== 51 || !xyz.every(Number.isFinite)
        || !Number.isInteger(segment) || !Array.isArray(planted)) return null;
      const joints: Point[] = [];
      for (let i = 0; i < xyz.length; i += 3) joints.push([xyz[i]/1000, xyz[i+1]/1000, xyz[i+2]/1000]);
      pose.push({ t, joints, segment, planted });
    }
    for (const row of rep.ball) {
      if (!Array.isArray(row) || !Number.isFinite(row[0]) || !Number.isInteger(row[1]) || !point(row[2])) return null;
      ball.push({ t: row[0], segment: row[1], point: row[2], gap: !!row[6] });
    }
    if (!pose.length || !ball.length) return null;
    if (lap) applySplits(times, lap);
    const audit = !lap && Number.isInteger(rep.audit) && times[rep.audit] !== undefined ? rep.audit : 0;
    return { times, audit, pose, ball, gate, trial: false };
  }
  const end = rep.cross?.t;
  const impacts = Array.isArray(rep.ball) ? rep.ball.flatMap(row =>
    Array.isArray(row) && row[4] === 'possible impact' && Number.isFinite(row[0])
      && end != null && total != null && row[0] > end - total && row[0] < end ? [row[0] as number] : []) : [];
  const flight = end != null && impacts.length === 1 ? end - impacts[0] : undefined;
  const metrics = { time: total, speed: rep.stats.speed, clearance: rep.cross?.margin, flight,
    control: total != null && flight != null ? total - flight : undefined };
  return { title: 'Solo replay', time, speed, side, clearance, metrics, lap, track: readTrack() };
}

// Field trial coordinates are already meters. Only the reference moves onto the selected clock.
function readTrial(json: string, id: 2 | 3 | 10 | 11, athlete?: { anchor: number; side: string; track: PassTrack | null }) {
  let rep: {
    drill: string; rep: number; ref: number; anchor: number; duration: number; gateX: number;
    value?: number; control?: number; flight?: number; speed?: number; clearance?: number;
    courseOK?: boolean; mark?: string; middleSplit: number; turnSplit: number; finish: number; outerX: number;
    turnClearance?: number; touchTimes?: number[]; touchCount?: number;
    pose: unknown[]; points: unknown[]; cross: Point;
  };
  try { rep = JSON.parse(json); } catch { return null; }
  const run = id === 11 || id === 10;
  if (rep?.drill !== (run ? 'Dribble' : 'Pass') || rep.rep !== id || rep.ref !== (run ? 10 : 2)) return null;
  const { anchor, duration } = rep;
  const gateX = run ? rep.outerX : rep.gateX;
  if (![anchor, duration].every(Number.isFinite) || anchor <= 0 || duration <= anchor || duration >= 60) return null;
  const side = Number.isFinite(gateX) && Math.abs(gateX) > .75 && Math.abs(gateX) < 1.75
    ? gateX < 0 ? 'Left' : 'Right' : 'Unknown';
  const mirrored = !!athlete && athlete.side !== 'Unknown' && side !== 'Unknown' && side !== athlete.side;
  const start = athlete?.anchor ?? anchor, offset = start - anchor;
  let lap: Lap | undefined;
  if (run) {
    if (rep.courseOK !== true || rep.mark !== 'Entry' || rep.finish > duration ||
        ![rep.middleSplit, rep.turnSplit, rep.finish].every(Number.isFinite)) return null;
    const touches = Array.isArray(rep.touchTimes) ? rep.touchTimes.map(t => Number.isFinite(t) ? t + offset : NaN) : undefined;
    lap = readLap(start, start + rep.middleSplit, start + rep.turnSplit, rep.finish + offset, touches, rep.touchCount);
    if (!lap) return null;
  }
  const transform = ([x,y,z]: Point): Point => [mirrored ? -x : x, y, z];
  const order = [0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15];
  function readTrack(): PassTrack | null {
    if (!Array.isArray(rep.pose) || !Array.isArray(rep.points)) return null;
    const pose: Pose[] = [], ball: Ball[] = [];
    for (const row of rep.pose) {
      if (!Array.isArray(row)) return null;
      const [t, xyz, segment] = row;
      if (!Number.isFinite(t) || !Number.isInteger(segment) || !Array.isArray(xyz)
        || xyz.length !== 17 || !xyz.every(point) || t + offset <= (pose.at(-1)?.t ?? -Infinity)) return null;
      pose.push({ t: t + offset, segment, joints: mirrored ? order.map(i => transform(xyz[i])) : xyz, planted: [] });
    }
    for (const row of rep.points) {
      if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isFinite) || !Number.isInteger(row[1])) return null;
      const t = row[0] + offset, prev = ball.at(-1);
      if (prev && prev.t >= t) return null;
      ball.push({ t, segment: row[1], point: transform([row[2],row[3],row[4]]), gap: !!prev && t - prev.t > .06 });
    }
    if (!pose.length || !ball.length) return null;
    const end = lap ? Math.min(duration, Math.max(lap.finish, pose.at(-1)!.t, ball.at(-1)!.t) - offset) : duration;
    const audit = athlete?.track?.audit ?? Math.round(anchor * 60), last = Math.round(end * 60);
    if (!athlete && (audit < 1 || audit >= last)) return null;
    const times = athlete?.track?.times ?? Array.from({ length: last + 1 }, (_, i) => i === 0 ? 0 : i === last ? end : anchor + (i-audit)/60);
    if (lap && !athlete) applySplits(times, lap);
    return { times, audit, pose, ball, gate: point(rep.cross) ? transform(rep.cross) : null, trial: true };
  }
  const metrics = lap ? { time: lap.finish - lap.start, clearance: rep.turnClearance } :
    { time: rep.value, speed: rep.speed, control: rep.control, flight: rep.flight, clearance: rep.clearance };
  // Only these two field trials have reviewed first-touch ranges in the Dec 20 metrics sheet.
  const manual = id === 3 ? '0.50–0.58' : id === 2 ? '0.68–0.75' : undefined;
  return { anchor, side, mirrored, metrics, manual, lap, track: readTrack() };
}

export function parseTrial(selected: string, reference: string, drill: Drill = 'Pass'): PassSampleData | null {
  const rep = readTrial(selected, drill === 'Dribble' ? 11 : 3);
  if (!rep) return null;
  const result: PassSampleData = { ...rep, title: 'Field trial', time: value(rep.metrics.time, 's') };
  const d1 = readTrial(reference, drill === 'Dribble' ? 10 : 2, rep);
  const track = rep.track;
  if (track && d1?.track) {
    const gaps: number[] = [];
    for (let i = -24; i <= 24; i++) {
      const frame = track.audit + i;
      const distance = hipGap(passFrame(track, frame).joints, passFrame(d1.track, frame).joints);
      if (distance != null) gaps.push(distance);
    }
    const mean = gaps.length >= 30 ? gaps.reduce((sum, x) => sum + x, 0) / gaps.length : null;
    result.title = 'Compare with D1';
    result.reference = { ...d1, track: d1.track, mean };
  }
  return result;
}

export function timeComparison(time?: number, reference?: number, lap = false) {
  if (time == null || reference == null || !Number.isFinite(time) || !Number.isFinite(reference)) return null;
  const difference = time - reference;
  if (Math.abs(difference) < .005) return lap ? 'Same lap time' : 'Same time to the gate';
  return value(Math.abs(difference), 's') + (difference < 0 ? ' faster' : ' slower') + (lap ? ' on the lap' : ' to the gate');
}

export function hipGap(a: Point[] | null, b: Point[] | null) {
  if (!a || !b) return null;
  const p = mix(a[7], a[8], .5), q = mix(b[7], b[8], .5);
  return Math.hypot(p[0]-q[0], p[1]-q[1]);
}

const mix = (a: Point, b: Point, f: number): Point =>
  [a[0] + f*(b[0]-a[0]), a[1] + f*(b[1]-a[1]), a[2] + f*(b[2]-a[2])];
const linked = (a: Ball, b: Ball) => a.segment === b.segment && !b.gap && b.t > a.t && b.t - a.t < 0.15;

export function passFrame(track: PassTrack, frame: number, observedOnly = false) {
  return passFrameAt(track, track.times[frame], observedOnly);
}

// Long, dense D1 clips are sampled at display refresh rate. Locate adjacent
// samples without scanning the rest of the recording on every redraw.
function atOrBefore(samples: { t: number }[], t: number) {
  let lo = 0, hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// Sample on the display clock during playback, keeping original frame indices for scrubbing.
export function passFrameAt(track: PassTrack, t: number, observedOnly = false) {
  const { pose, ball } = track;
  const near = <T extends { t: number }>(a?: T, b?: T) => {
    const sample = !a || (b && b.t - t <= t - a.t) ? b : a;
    return sample && Math.abs(sample.t - t) < .018 ? sample : null;
  };
  const i = atOrBefore(pose, t + (track.trial ? 0 : .001));
  const p = pose[i], q = pose[i+1];
  let joints: Point[] | null = track.trial ? near(p,q)?.joints ?? null : p && t - p.t <= 0.0105 ? p.joints : null;
  if (p && q && p.segment === q.segment && q.t > p.t && (track.trial ? q.t - p.t <= .055 : q.t - p.t < .13 && t - p.t < .11)) {
    const f = Math.max(0, (t-p.t)/(q.t-p.t));
    joints = p.joints.map((v, k) => mix(v, q.joints[k], f));
  }
  const j = atOrBefore(ball, t), a = ball[j], b = ball[j+1];
  const nearest = a?.t === t ? a : track.trial ? near(a,b) : null;
  // In observed-only mode use the closest recorded sample, never interpolate around a fit.
  const blend = !observedOnly && a && b && t > a.t && linked(a,b);
  const estimated = blend ? a.observed === false || b.observed === false : nearest?.observed === false;
  let position = blend ? mix(a.point, b.point, (t-a.t)/(b.t-a.t)) : nearest?.point ?? null;
  if ((observedOnly && !nearest?.observed) || (track.run && estimated)) position = null;
  return { joints, position, estimated, planted: p?.planted ?? [], lastBall: j };
}

// A reference can end before the player does. Offer a way back to a
// shared frame instead of freezing the last known D1 pose over later play.
export function comparisonFrame(track: PassTrack, reference: PassTrack) {
  const paired = (i: number) => {
    const t = track.times[i];
    return passFrameAt(track, t).joints && passFrameAt(reference, t).joints;
  };
  const start = reference.audit;
  if (paired(start)) return start;
  for (let d = 1; d < track.times.length; d++) {
    if (start + d < track.times.length && paired(start + d)) return start + d;
    if (start >= d && paired(start - d)) return start - d;
  }
  return -1;
}

export const edges = [[1,2],[1,3],[3,5],[2,4],[4,6],[1,7],[2,8],[7,8],[7,9],[8,10],[9,11],[10,12],
  [11,13],[12,14],[13,15],[14,16],[11,15],[12,16]];
const field: Point[] = [[-4.8,-3.6,0],[4.8,-3.6,0],[4.8,10,0],[-4.8,10,0]];
export const follow = { free: false, yaw: 26 * Math.PI / 180, pitch: Math.PI / 6 };

export function drawPassAtTime(canvas: HTMLCanvasElement, track: PassTrack, time: number, camera: typeof follow,
  reference?: PassTrack, lap?: Lap, observedOnly = false, smoothFollow = true) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
  if (w < 30 || h < 30) return;
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.lineCap = 'round';
  const player = passFrameAt(track, time, observedOnly);
  const ghost = reference && passFrameAt(reference, time, observedOnly);
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const plane = ([x,y,z]: Point) => [c*x+s*y, (c*y-s*x)*Math.sin(camera.pitch)+z*Math.cos(camera.pitch)];
  const focus = player.joints ?? track.pose[0].joints;
  let [cx,cy] = plane(mix(focus[7], focus[8], 0.5)), scale = (h-28)/2.72;
  if (camera.free) {
    const corners = field.concat(track.goal ?? []).map(plane), xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    cx = (Math.min(...xs)+Math.max(...xs))/2;
    cy = (Math.min(...ys)+Math.max(...ys))/2;
    scale = Math.min((w-26)/(Math.max(...xs)-Math.min(...xs)), (h-28)/(Math.max(...ys)-Math.min(...ys)));
  } else if (smoothFollow) {
    ({ cx, cy, scale } = cameraFraming(track, time, plane, w, h, observedOnly, reference));
  } else {
    // The public station reel has its own approved framing and 60 Hz edit.
    for (const p of [player.position, ghost?.position, ...(ghost?.joints ?? [])]) {
      if (!p) continue;
      const [x,y] = plane(p);
      scale = Math.min(scale, (w-26)/(2*Math.abs(x-cx)+0.35), (h-28)/(2*Math.abs(y-cy)+0.35));
    }
  }
  const screen = (p: Point): [number, number] => {
    const [x,y] = plane(p);
    return [w/2 + (x-cx)*scale, h/2 - (y-cy)*scale];
  };
  const line = (a: Point, b: Point, color: string, width = 1) => {
    ctx.beginPath(); ctx.moveTo(...screen(a)); ctx.lineTo(...screen(b));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  };
  const dot = (p: Point, color: string, r: number, rim = '#062329') => {
    ctx.beginPath(); ctx.arc(...screen(p), r, 0, Math.PI*2);
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = rim; ctx.lineWidth = 1; ctx.stroke();
  };
  const polygon = (points: Point[], fill: string, border: string) => {
    ctx.beginPath(); points.forEach(p => ctx.lineTo(...screen(p))); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = border; ctx.lineWidth = 1.5; ctx.stroke();
  };
  polygon(field, '#173c35', '#568f79');
  for (let x = -4; x <= 4; x++) line([x,-3.6,0],[x,10,0],'#3564547f');
  for (let y = -3; y <= 10; y++) line([-4.8,y,0],[4.8,y,0],'#3564547f');
  if (!track.shooting) polygon([[-.75,-.75,0],[.75,-.75,0],[.75,.75,0],[-.75,.75,0]], lap && time >= lap.finish ? '#29efae5c' : '#29efae20', '#39dbad');
  ctx.setLineDash([4,5]);
  line([0,-3.6,0],[0,10,0],'#86bfa0'); line([-4.8,4,0],[4.8,4,0],'#97ccbb');
  ctx.setLineDash([]);
  const gates = [-1.75,-.75,.75,1.75];
  if (lap) {
    line([-.75,0,0],[.75,0,0], time >= lap.outer ? '#ffe139' : 'white', 2.5);
    for (let i = 0; i < 3; i++) {
      const active = i === 1 ? time < lap.middle : time >= lap.middle && time < lap.outer;
      line([gates[i],4,0], [gates[i+1],4,0], active ? '#ffe139' : '#39dbad', active ? 3 : 1);
    }
  }
  for (const x of gates) {
    dot([x,4,0], '#70caf8', 3); line([x,4,0],[x,4,.15], '#beeeff', 2);
  }
  if (track.goal?.length === 4) {
    // Only the reference body and ball move. The field uses the athlete’s calibration.
    const [a,b,c,d] = track.goal;
    polygon(track.goal, '#96c7e617', 'white');
    for (let i = 1; i < 18; i++) line(mix(a,b,i/18), mix(d,c,i/18), '#96c7e666', .5);
    for (let i = 1; i < 6; i++) line(mix(a,d,i/6), mix(b,c,i/6), '#96c7e666', .5);
    line(a,b,'white',2);
  }
  const draw = (path: PassTrack, { joints, position, estimated, planted, lastBall }: typeof player, purple?: string) => {
    const tint = purple ?? '#ffbd3d';
    const trail = (a: Ball, b: Ball, end = b.point) => {
      if (!linked(a,b) || (observedOnly && (!a.observed || !b.observed))) return;
      const fitted = a.observed === false || b.observed === false;
      if (fitted) ctx.setLineDash([3,3]);
      line(a.point,end,tint,1.5);
      if (fitted) ctx.setLineDash([]);
    };
    for (let i = 1; i <= lastBall; i++) {
      trail(path.ball[i-1], path.ball[i]);
    }
    const prev = path.ball[lastBall], next = path.ball[lastBall+1];
    if (position && prev && next) trail(prev, next, position);
    if (!observedOnly && path.gate) dot(path.gate, 'transparent', 5, purple ?? 'white');
    if (joints) {
      const width = Math.max(2,Math.min(10,scale*.068));
      const color = (i: number) => purple ?? (i === 0 ? '#78f5bf' : i%2 ? 'white' : '#27e5ff');
      const floor = (i: number): Point => [joints[i][0], joints[i][1], 0];
      for (const [a,b] of edges) line(floor(a),floor(b),'#0004',width);
      polygon([joints[1],joints[2],joints[8],joints[7]], purple ? '#c5a2ff50' : '#78f5bf50', 'transparent');
      for (const [a,b] of edges) line(joints[a],joints[b],color(b),width);
      const shoulders = mix(joints[1],joints[2],.5);
      line(joints[0],shoulders,color(0),width);
      line(shoulders,mix(joints[7],joints[8],.5),color(0),width);
      joints.forEach((v,i) => dot(v, planted.includes(i) ? '#78f5bf' : color(i), width*(i ? .71 : 1.45)));
    }
    if (position) {
      dot([position[0],position[1],0], '#0008', Math.max(2.5,scale*.065));
      if (estimated) ctx.setLineDash([3,3]);
      dot(position, tint, Math.max(4,scale*.11), 'white');
      if (estimated) ctx.setLineDash([]);
    }
  };
  if (ghost && reference) {
    ctx.save();
    ctx.globalAlpha = smoothFollow ? .69 : .45;
    draw(reference, ghost, '#c5a2ff');
    ctx.restore();
  }
  draw(track, player);
}
