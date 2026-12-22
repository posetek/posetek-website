// Both sample formats use camera A’s clock. Normalize to meters before drawing.
type Point = [number, number, number];
type Pose = { t: number; joints: Point[]; segment: number; planted: number[] };
type Ball = { t: number; point: Point; segment: number; gap: boolean };
export type PassTrack = { times: number[]; audit: number; pose: Pose[]; ball: Ball[]; gate: Point | null; trial?: boolean };
type Measurements = { time?: number; control?: number; flight?: number; speed?: number; clearance?: number };
type Result = { track: PassTrack | null; side: string; metrics: Measurements; manual?: string };
export type PassSampleData = Result & {
  title: string; time: string; reference?: Result & { track: PassTrack; mirrored: boolean; mean: number | null };
};

const point = (v: unknown): v is Point => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
export const value = (n: unknown, unit: string) => typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) + ' ' + unit : '—';

export function parsePass(json: string) {
  let rep: {
    id: number; drill: string; stats: { zoneSeconds?: number; speed?: number };
    cross?: { t: number; position: Point; label: string; margin: number };
    stamps: number[][]; pose: unknown[]; ball: unknown[]; audit: number;
  };
  try { rep = JSON.parse(json); } catch { return null; }
  if (rep?.id !== 2 || rep.drill !== 'Pass' || !rep.stats) return null;
  const time = value(rep.stats.zoneSeconds, 's'), speed = value(rep.stats.speed, 'm/s');
  const gate = point(rep.cross?.position) ? rep.cross.position : null;
  const side = typeof rep.cross?.label === 'string' ? rep.cross.label : 'Gate';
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
    const audit = Number.isInteger(rep.audit) && times[rep.audit] !== undefined ? rep.audit : 0;
    return { times, audit, pose, ball, gate };
  }
  const end = rep.cross?.t, total = rep.stats.zoneSeconds;
  const impacts = Array.isArray(rep.ball) ? rep.ball.flatMap(row =>
    Array.isArray(row) && row[4] === 'possible impact' && Number.isFinite(row[0])
      && end != null && total != null && row[0] > end - total && row[0] < end ? [row[0] as number] : []) : [];
  const flight = end != null && impacts.length === 1 ? end - impacts[0] : undefined;
  const metrics = { time: total, speed: rep.stats.speed, clearance: rep.cross?.margin, flight,
    control: total != null && flight != null ? total - flight : undefined };
  return { title: 'Solo replay', time, speed, side, clearance, metrics, track: readTrack() };
}

// Field trial coordinates are already meters. Only the reference moves onto the selected clock.
function trialPass(json: string, id: 2 | 3, athlete?: { anchor: number; side: string; track: PassTrack | null }) {
  let rep: {
    drill: string; rep: number; ref: number; anchor: number; duration: number; gateX: number;
    value?: number; control?: number; flight?: number; speed?: number; clearance?: number;
    pose: unknown[]; points: unknown[]; cross: Point;
  };
  try { rep = JSON.parse(json); } catch { return null; }
  if (rep?.drill !== 'Pass' || rep.rep !== id || rep.ref !== 2) return null;
  const { anchor, duration, gateX } = rep;
  if (![anchor, duration].every(Number.isFinite) || anchor <= 0 || duration <= anchor || duration >= 60) return null;
  const side = Number.isFinite(gateX) && Math.abs(gateX) > .75 && Math.abs(gateX) < 1.75
    ? gateX < 0 ? 'Left' : 'Right' : 'Unknown';
  const mirrored = !!athlete && athlete.side !== 'Unknown' && side !== 'Unknown' && side !== athlete.side;
  const offset = (athlete?.anchor ?? anchor) - anchor;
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
    const audit = athlete?.track?.audit ?? Math.round(anchor * 60), last = Math.round(duration * 60);
    if (!pose.length || !ball.length || (!athlete && (audit < 1 || audit >= last))) return null;
    const times = athlete?.track?.times ?? Array.from({ length: last + 1 }, (_, i) => i === 0 ? 0 : i === last ? duration : anchor + (i-audit)/60);
    return { times, audit, pose, ball, gate: point(rep.cross) ? transform(rep.cross) : null, trial: true };
  }
  const metrics = { time: rep.value, speed: rep.speed, control: rep.control, flight: rep.flight, clearance: rep.clearance };
  // Only these two field trials have reviewed first-touch ranges in the Dec 20 metrics sheet.
  return { anchor, side, mirrored, metrics, manual: id === 3 ? '0.50–0.58' : '0.68–0.75', track: readTrack() };
}

export function parseTrial(selected: string, reference: string): PassSampleData | null {
  const rep = trialPass(selected, 3);
  if (!rep) return null;
  const result: PassSampleData = { ...rep, title: 'Field trial', time: value(rep.metrics.time, 's') };
  const d1 = trialPass(reference, 2, rep);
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

export function timeComparison(time?: number, reference?: number) {
  if (time == null || reference == null || !Number.isFinite(time) || !Number.isFinite(reference)) return null;
  const difference = time - reference;
  if (Math.abs(difference) < .005) return 'Same time to the gate';
  return value(Math.abs(difference), 's') + (difference < 0 ? ' faster' : ' slower') + ' to the gate';
}

export function hipGap(a: Point[] | null, b: Point[] | null) {
  if (!a || !b) return null;
  const p = mix(a[7], a[8], .5), q = mix(b[7], b[8], .5);
  return Math.hypot(p[0]-q[0], p[1]-q[1]);
}

const mix = (a: Point, b: Point, f: number): Point =>
  [a[0] + f*(b[0]-a[0]), a[1] + f*(b[1]-a[1]), a[2] + f*(b[2]-a[2])];
const linked = (a: Ball, b: Ball) => a.segment === b.segment && !b.gap && b.t > a.t && b.t - a.t < 0.15;

export function passFrame(track: PassTrack, frame: number) {
  const t = track.times[frame], { pose, ball } = track;
  const near = <T extends { t: number }>(a?: T, b?: T) => {
    const sample = !a || (b && b.t - t <= t - a.t) ? b : a;
    return sample && Math.abs(sample.t - t) < .018 ? sample : null;
  };
  const i = pose.findLastIndex(p => p.t <= t + (track.trial ? 0 : .001));
  const p = pose[i], q = pose[i+1];
  let joints: Point[] | null = track.trial ? near(p,q)?.joints ?? null : p && t - p.t <= 0.0105 ? p.joints : null;
  if (p && q && p.segment === q.segment && q.t > p.t && (track.trial ? q.t - p.t <= .055 : q.t - p.t < .13 && t - p.t < .11)) {
    const f = Math.max(0, (t-p.t)/(q.t-p.t));
    joints = p.joints.map((v, k) => mix(v, q.joints[k], f));
  }
  const j = ball.findLastIndex(b => b.t <= t), a = ball[j], b = ball[j+1];
  const position = a?.t === t ? a.point : a && b && linked(a,b) ? mix(a.point, b.point, (t-a.t)/(b.t-a.t)) :
    track.trial ? near(a,b)?.point ?? null : null;
  return { joints, position, planted: p?.planted ?? [], lastBall: j };
}

const edges = [[1,2],[1,3],[3,5],[2,4],[4,6],[1,7],[2,8],[7,8],[7,9],[8,10],[9,11],[10,12],
  [11,13],[12,14],[13,15],[14,16],[11,15],[12,16]];
const field: Point[] = [[-4.8,-3.6,0],[4.8,-3.6,0],[4.8,10,0],[-4.8,10,0]];
export const follow = { free: false, yaw: 26 * Math.PI / 180, pitch: Math.PI / 6 };

export function drawPass(canvas: HTMLCanvasElement, track: PassTrack, frame: number, camera: typeof follow, reference?: PassTrack) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
  if (w < 30 || h < 30) return;
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.lineCap = 'round';
  const player = passFrame(track, frame);
  const ghost = reference && passFrame(reference, frame);
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const plane = ([x,y,z]: Point) => [c*x+s*y, (c*y-s*x)*Math.sin(camera.pitch)+z*Math.cos(camera.pitch)];
  const focus = player.joints ?? track.pose[0].joints;
  let [cx,cy] = plane(mix(focus[7], focus[8], 0.5)), scale = (h-28)/2.72;
  if (camera.free) {
    const corners = field.map(plane), xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    cx = (Math.min(...xs)+Math.max(...xs))/2;
    cy = (Math.min(...ys)+Math.max(...ys))/2;
    scale = Math.min((w-26)/(Math.max(...xs)-Math.min(...xs)), (h-28)/(Math.max(...ys)-Math.min(...ys)));
  } else {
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
  polygon([[-.75,-.75,0],[.75,-.75,0],[.75,.75,0],[-.75,.75,0]], '#29efae20', '#39dbad');
  ctx.setLineDash([4,5]);
  line([0,-3.6,0],[0,10,0],'#86bfa0'); line([-4.8,4,0],[4.8,4,0],'#97ccbb');
  ctx.setLineDash([]);
  for (const x of [-1.75,-.75,.75,1.75]) {
    dot([x,4,0], '#70caf8', 3); line([x,4,0],[x,4,.15], '#beeeff', 2);
  }
  const draw = (path: PassTrack, { joints, position, planted, lastBall }: typeof player, purple?: string) => {
    const tint = purple ?? '#ffbd3d';
    for (let i = 1; i <= lastBall; i++) {
      const a = path.ball[i-1], b = path.ball[i];
      if (linked(a,b)) line(a.point,b.point,tint,1.5);
    }
    const prev = path.ball[lastBall], next = path.ball[lastBall+1];
    if (position && prev && next && linked(prev, next)) line(prev.point,position,tint,1.5);
    if (path.gate) dot(path.gate, 'transparent', 5, purple ?? 'white');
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
      dot(position, tint, Math.max(4,scale*.11), 'white');
    }
  };
  if (ghost && reference) draw(reference, ghost, '#c5a2ff');
  draw(track, player);
}
