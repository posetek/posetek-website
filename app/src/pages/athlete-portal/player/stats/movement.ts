import { point, type Point } from './pass-scene';

export type Phase = {
  kind: string; number: number; frame: number; t: number; side: 'left' | 'right'; legLength: number;
  joints: Point[]; ball?: Point; angles: (number | null)[];
};
export type Touch = { t: number; kind: string; side?: string; ball?: Point; uncertain?: boolean; distanceCm?: number };
export type Quality = {
  bodyCoveragePct?: number | null; ballCoveragePct?: number | null;
  longestBallGapS?: number | null; medianComHeightCm?: number | null;
};
export type Movement = Quality & { phases: Phase[]; touches: Touch[]; estimated: boolean; reason?: string };
type Track = { sourceTakeId: string; window: [number, number]; touches: Touch[]; phases?: Phase[] };
type Estimates = Quality & {
  sourceTakeId: string; replaySha256: string; touches: Touch[]; phases: Phase[]; withheld: { reason: string }[];
};

const nonnegative = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const coverage = (n: unknown) => nonnegative(n) && n <= 100;

export function validPhase(p: Phase) {
  return ['touch', 'plant', 'pass', 'shot', 'receive', 'setup', 'extra'].includes(p?.kind) &&
    (p.side === 'left' || p.side === 'right') && Number.isSafeInteger(p.number) && p.number >= 0 &&
    Number.isSafeInteger(p.frame) && p.frame >= 0 && nonnegative(p.t) && Number.isFinite(p.legLength) && p.legLength > 0 &&
    Array.isArray(p.joints) && p.joints.length === 17 && p.joints.every(point) && (p.ball == null || point(p.ball)) &&
    Array.isArray(p.angles) && p.angles.length === 6 && p.angles.every(a => a === null || (Number.isFinite(a) && Math.abs(a) <= 180));
}

function usable(p: Phase) {
  return validPhase(p) && p.legLength > .41 && p.legLength < 1.21 && p.joints.every(j => Math.hypot(...j) < 4) &&
    (p.ball ? Math.hypot(...p.ball) < 4 : p.kind === 'plant');
}

function estimates(track: Track, local: string | undefined, digest: string | undefined, reference: boolean): Estimates | undefined {
  if (!local || local.length > 8 * 1024 * 1024 || digest?.length !== 64) return;
  let item: Estimates;
  try { item = JSON.parse(local)[reference ? 'reference' : 'player']; } catch { return; }
  if (item?.sourceTakeId !== track.sourceTakeId || item.replaySha256 !== digest ||
      !coverage(item.bodyCoveragePct) || !coverage(item.ballCoveragePct) || !nonnegative(item.longestBallGapS) ||
      !nonnegative(item.medianComHeightCm ?? 0) || !Array.isArray(item.withheld) ||
      !item.withheld.every(w => typeof w?.reason === 'string') ||
      !Array.isArray(item.phases) || item.phases.length > 20000 || !item.phases.every(validPhase) ||
      !Array.isArray(item.touches) || item.touches.length !== track.touches.length ||
      !item.touches.every((a, i) => {
        const b = track.touches[i];
        return a?.t === b.t && a.kind === b.kind && nonnegative(a.distanceCm ?? 0) &&
          (b.side == null || a.side === b.side) && !b.uncertain;
      })) return;
  return item;
}

// Keep movement on the original recording's clock, before replay alignment or mirroring.
export function loadMovement(track: Track, row?: Quality, local?: string, digest?: string): Movement | undefined {
  const notes = estimates(track, local, digest, !row);
  const touches = notes?.touches ?? track.touches;
  const phases = (notes?.phases ?? track.phases ?? []).filter(p => {
    if (!usable(p) || Math.abs(p.t - p.frame / 60) >= .001 ||
        p.t < track.window[0] - 1/60 || p.t > track.window[1] + 1/60) return false;
    if (p.kind === 'plant') return true;
    const touch = touches[p.number - 1];
    return touch?.kind === p.kind && !touch.uncertain && Math.abs(p.t - touch.t) <= .018 &&
      (touch.side == null || p.side === touch.side);
  });
  const bodyCoveragePct = notes?.bodyCoveragePct ?? row?.bodyCoveragePct;
  const ballCoveragePct = notes?.ballCoveragePct ?? row?.ballCoveragePct;
  const longestBallGapS = notes?.longestBallGapS ?? row?.longestBallGapS;
  const medianComHeightCm = notes?.medianComHeightCm ?? row?.medianComHeightCm;
  const reason = notes?.withheld[0]?.reason;
  if (!phases.length && !touches.some(t => t.distanceCm != null && !t.uncertain) && !reason &&
      bodyCoveragePct == null && ballCoveragePct == null && longestBallGapS == null && medianComHeightCm == null) return;
  return { phases, touches, bodyCoveragePct, ballCoveragePct, longestBallGapS, medianComHeightCm, estimated: !!notes, reason };
}

const flip = ([x, y, z]: Point): Point => [-x, y, z];
const mirror = (j: Point[]) => [0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15].map(i => flip(j[i]));
const midpoint = (a: Point, b: Point) => a.map((v, i) => (v + b[i]) / 2) as Point;
const foot = (j: Point[], side: number) => midpoint(j[13 + side], j[15 + side]);

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2;
}

// Select the recorded pose nearest the joint and angle medians, matching iPhone.
export function typical(movement: Movement, kind: string): Phase | undefined {
  const group = movement.phases.filter(p => p.kind === kind && usable(p));
  if (!group.length) return;
  const vectors = group.map(p => {
    const j = p.side === 'left' ? mirror(p.joints) : p.joints;
    return [midpoint(j[1], j[2]), j[9], j[10], j[11], j[12], foot(j, 0), foot(j, 1)].flat();
  });
  const target = vectors[0].map((_, i) => median(vectors.map(v => v[i])));
  const angles = group[0].angles.map((_, i) => {
    const values = group.map(p => p.angles[i]).filter(a => a !== null);
    return values.length ? median(values) : null;
  });
  let best: Phase | undefined, minimum = Infinity;
  group.forEach((p, i) => {
    const delta = p.angles.flatMap((a, k) => a == null || angles[k] == null ? [] : [Math.abs(a - angles[k])]);
    if (!delta.length) return;
    let cost = vectors[i].reduce((sum, v, k) => sum + Math.abs(v - target[k]), 0) / target.length;
    cost += delta.reduce((sum, v) => sum + v, 0) / delta.length / 90;
    if (p.angles[0] == null) cost += .07;
    if (p.angles[3] == null) cost += .02;
    if (cost < minimum) { minimum = cost; best = p; }
  });
  return best;
}

// Return player-local metres, with the contact ball or planted foot fixed.
export function overlay(d1: Phase, player: Phase): Point[] | undefined {
  if (player.kind !== d1.kind || !usable(player) || !usable(d1)) return;
  const mirrored = player.side !== d1.side;
  const joints = mirrored ? mirror(d1.joints) : d1.joints;
  const side = player.side === 'left' ? 0 : 1;
  const plant = player.kind === 'plant';
  const a = plant ? foot(player.joints, side) : player.ball;
  const b = plant ? foot(joints, side) : mirrored && d1.ball ? flip(d1.ball) : d1.ball;
  if (!a || !b) return;
  return joints.map(j => j.map((v, k) => (v + (a[k] - b[k])) * player.legLength) as Point);
}
