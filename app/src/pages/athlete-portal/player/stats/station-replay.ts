import type { PoseShadow } from '../../../home/use-pose-demo';
import type { PoseFrame, PoseSequence } from '../../../home/pose-demo';
import type { RepReplay } from './rep-sequence';
import { isSegment, type StationRep } from './station-results';

const landmarks = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
type Sample = { t: number; [key: string]: unknown };
const fps = 60;
const point = (p: unknown): p is number[] => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && Math.abs(n) < 1000);
const valid = (samples: unknown): samples is Sample[] => Array.isArray(samples) && samples.length <= 20000
  && samples.every((p, i) => Number.isFinite(p?.t) && p.t >= 0 && (!i || p.t >= samples[i - 1].t));

// A nearest sample within one frame of a 30 Hz source. A gap stays blank.
// No filling between segments or stretching the last sample to cover a dropout.
function sampler(samples: Sample[]) {
  let i = 0;
  return (time: number) => {
    while (i + 1 < samples.length && Math.abs(samples[i + 1].t - time) <= Math.abs(samples[i].t - time)) i++;
    return samples[i] && Math.abs(samples[i].t - time) <= 1 / 30 ? samples[i] : null;
  };
}

// Orthographic view from behind and above. Coordinates use the same scale for
// body and ball. RepStage fits this projection to the available canvas.
const project = ([x, y, z]: number[]) => [x, -.6 * y - .8 * z];

export function stationReplay(raw: unknown, rep: StationRep) {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const { pose, points, motion, touches, window: span } = data;
  if (data.schemaVersion !== 1 || data.sourceTakeId !== rep.sourceTakeId || data.drillType !== rep.drill
    || !valid(pose) || !valid(points) || !valid(motion) || !valid(touches)
    || !Array.isArray(span) || span.length !== 2 || !span.every(Number.isFinite)
    || span[0] < 0 || span[1] <= span[0] || span[1] - span[0] > 90) return null;
  const poseAt = sampler(pose), ballAt = sampler(points), motionAt = sampler(motion);
  const recovered = new Set<number>();
  const frames: PoseFrame[] = [], ball: NonNullable<PoseSequence['ball']> = [];
  const phases: NonNullable<PoseSequence['phases']> = [];
  let hasBody = false;
  const count = Math.round((span[1] - span[0]) * fps) + 1;
  for (let i = 0; i < count; i++) {
    const time = span[0] + i / fps;
    const joints = poseAt(time)?.joints;
    const frame: PoseFrame = Array(33).fill(null);
    if (Array.isArray(joints) && joints.length === 17 && joints.every(point)) {
      landmarks.forEach((index, j) => { frame[index] = project(joints[j]); });
      hasBody = true;
    }
    frames.push(frame);
    const sample = ballAt(time);
    if (sample && typeof sample.observed === 'boolean' && point(sample.position)) {
      if (!sample.observed) recovered.add(i);
      const [x, y] = project(sample.position);
      ball.push({ x, y, radius: .11 });
    } else ball.push(null);
    if (i % 6 === 0 && rep.drill === 'receiveTurn') {
      const speed = motionAt(time)?.speed;
      const title = typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed.toFixed(1) + ' m/s' : 'Speed unavailable';
      if (phases.at(-1)?.title !== title) phases.push({ from: i, title, color: '#b7f34a' });
    }
  }
  const contacts = touches.filter(p => (p.kind === 'strike' || p.kind === 'shot') && p.t >= span[0] && p.t <= span[1]);
  const contact = contacts.length === 1 ? contacts[0] : null;
  const strike = contact && point(contact.ball) && (contact.side === 'left' || contact.side === 'right')
    ? { frame: Math.round((contact.t - span[0]) * fps), ball: project(contact.ball), side: contact.side } : null;
  const replay: RepReplay | null = hasBody ? {
    sequence: { key: rep.drill, label: rep.drillTitle, title: rep.drillTitle, frames, ball, fps, phases, markers: {}, metrics: [] },
    scene: { aspect: 1, groundY: null, metersPerWidth: null, originX: null, direction: null },
    anchor: null, nominalRate: false, metadata: {},
  } : null;
  return { replay, recovered, strike, distances: touches.map(p => typeof p.distanceCm === 'number' && Number.isFinite(p.distanceCm)
    && p.distanceCm >= 0 ? p.distanceCm.toFixed(1) + ' cm' : '—') };
}

export async function checkedReplay(bytes: ArrayBuffer, rep: StationRep) {
  if (!rep.replay) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, value => value.toString(16).padStart(2, '0')).join('') !== rep.replay.sha256) return null;
  return stationReplay(JSON.parse(new TextDecoder().decode(bytes)), rep);
}

type Playback = NonNullable<ReturnType<typeof stationReplay>>;

export function displayedReplay(result: Playback, originalsOnly: boolean) {
  if (!result.replay || !originalsOnly) return result.replay;
  const { sequence } = result.replay;
  return { ...result.replay, sequence: {
    ...sequence, ball: sequence.ball?.map((p, i) => result.recovered.has(i) ? null : p),
  } };
}

// Trial data comes only from an explicit, local file selection. It has no
// authority to request Storage objects, change a score or name another player.
export function localTrial(raw: unknown, rep: StationRep) {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.approvedTrial !== true || !isSegment(data.sourceTakeId) || data.sourceTakeId === rep.sourceTakeId
    || !valid(data.pose) || !data.pose.every(p => Array.isArray(p.joints) && p.joints.length === 17 && p.joints.every(point))
    || !valid(data.points) || !data.points.every(p => point(p.position) && typeof p.observed === 'boolean')
    || !Array.isArray(data.phases) || data.phases.length > 20000) return null;
  return stationReplay(data, { ...rep, sourceTakeId: data.sourceTakeId });
}

export function trialShadow(player: Playback, trial: Playback, originalsOnly: boolean): PoseShadow | null {
  const reference = displayedReplay(trial, originalsOnly);
  if (!player.replay || !reference || player.replay.sequence.key !== reference.sequence.key) return null;
  const sequence = reference.sequence;
  let offset = 0, aligned = sequence;
  if (sequence.key === 'finishPass') {
    const a = player.strike, b = trial.strike;
    if (!a || !b) return null;
    offset = b.frame - a.frame;
    const sign = a.side === b.side ? 1 : -1;
    const transform = ([x, y]: number[]) => [a.ball[0] + sign * (x - b.ball[0]), a.ball[1] + y - b.ball[1]];
    aligned = { ...sequence, frames: sequence.frames.map(frame => frame.map(p => p ? transform(p) : null)),
      ball: sequence.ball?.map(p => {
        if (!p) return null;
        const [x, y] = transform([p.x, p.y]);
        return { ...p, x, y };
      }) };
  }
  return { sequence: aligned, frameFor(frame) {
    const i = frame + offset;
    return i >= 0 && i < aligned.frames.length ? i : null;
  } };
}
