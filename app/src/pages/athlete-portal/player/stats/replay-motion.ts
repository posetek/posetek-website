import type { PassTrack, Point } from './pass-scene';

type Pose = PassTrack['pose'][number];
type Project = (point: Point) => number[];

// A turn changes left-to-right orientation progressively. A brief label
// reversal flips the shoulder or hip axis and then snaps it back.
function alignment(a: Point[], b: Point[], first: number) {
  const axis = (j: Point[]) => j[first].map((x, k) => x - j[first + 1][k]);
  const x = axis(a), y = axis(b);
  const width = Math.hypot(...x), other = Math.hypot(...y);
  if (Math.min(width, other) < .06) return 0;
  return x.reduce((sum, v, k) => sum + v * y[k], 0) / (width * other);
}

// Look for two sharp reversals enclosing at most 1/4 second of continuous
// movement. Both bounding frames must agree on the direction of the torso.
// Never carry a label change forward indefinitely after a fast turn.
function repairBurst(poses: Pose[], i: number, joint: number, end: number, locked: Set<number>) {
  const before = poses[i - 1], first = poses[i];
  const opening = alignment(before.joints, first.joints, joint);
  if (opening > -.55 || first.t - before.t > .055) return;
  for (let j = i; j <= i + 5 && j + 1 < poses.length; j++) {
    const last = poses[j], after = poses[j + 1];
    if (locked.has(j) || last.t - first.t > .251 || after.t - last.t > .055 ||
        before.segment !== last.segment || before.segment !== after.segment) return;
    const closing = alignment(last.joints, after.joints, joint);
    if (closing > .1) continue;
    if (closing > -.55 || alignment(before.joints, after.joints, joint) < .1) return;

    // A tracker may reverse just the torso. Only exchange a distal pair
    // if it, too, moves more continuously with the labels exchanged.
    const pairs = [joint];
    for (let k = joint + 2; k < end; k += 2) {
      const start = alignment(before.joints, first.joints, k);
      const finish = alignment(last.joints, after.joints, k);
      if (start + finish < -.9 && start < 0 && finish < 0) pairs.push(k);
    }
    if (pairs.length === 1 && Math.max(opening, closing) > -.8) return;
    for (let k = i; k <= j; k++) {
      const joints = poses[k].joints.slice();
      for (const n of pairs) [joints[n], joints[n + 1]] = [joints[n + 1], joints[n]];
      poses[k] = { ...poses[k], joints };
    }
    return;
  }
}

// Only exchange labels on existing observed points. Never supply these
// display coordinates to measurements, trial matching or contact detection.
export function prepareReplayTrack(track: PassTrack): PassTrack {
  if (!track.trial) return track;
  const pose = track.pose.slice();
  const locked = new Set<number>();
  const audit = track.times[track.audit];
  pose.forEach((p, i) => { if (p.planted.length || Math.abs(p.t - audit) <= .026) locked.add(i); });
  // Keep the exact foot assignment at ball contact, even if the arms flip.
  const contacts = new Set(locked);
  for (const t of track.contactTimes ?? track.run?.touches ?? []) {
    for (let i = lowerBound(pose, t - .026); i < pose.length && pose[i].t <= t + .026; i++) contacts.add(i);
  }
  for (let i = 1; i < pose.length - 1; i++) {
    repairBurst(pose, i, 1, 7, locked);
    repairBurst(pose, i, 7, 17, contacts);
  }
  return { ...track, pose };
}

function lowerBound(samples: { t: number }[], time: number) {
  let low = 0, high = samples.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (samples[mid].t < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

// Smooth just the camera target. During missing frames stay by the nearest
// recorded hips rather than jumping to the beginning of the recording.
function center(poses: Pose[], time: number, plane: Project) {
  const index = lowerBound(poses, time);
  const nearest = index === poses.length || (index > 0 && time - poses[index - 1].t <= poses[index].t - time)
    ? poses[index - 1] : poses[index];
  let x = 0, y = 0, total = 0;
  const t = Math.min(Math.max(time, nearest.t - .075), nearest.t + .075);
  for (let i = lowerBound(poses, t - .1); i < poses.length && poses[i].t <= t + .1; i++) {
    const weight = (1 - ((poses[i].t - t) / .1) ** 2) ** 2;
    const a = plane(poses[i].joints[7]), b = plane(poses[i].joints[8]);
    x += (a[0] + b[0]) * .5 * weight;
    y += (a[1] + b[1]) * .5 * weight;
    total += weight;
  }
  return { cx: x / total, cy: y / total };
}

// In follow mode frame the nearby recorded motion, not just the last dot.
// Ease out ahead of flight and release more slowly after the ball disappears.
// This is a pure function of replay time so scrubbing and playback agree.
export function cameraFraming(track: PassTrack, time: number, plane: Project, width: number, height: number,
  observedOnly = false, reference?: PassTrack) {
  const { cx, cy } = center(track.pose, time, plane);
  const normal = (height - 28) / 2.72;

  // Use the spare space on the other side of the athlete during a long
  // shot. Only reduce the drawing size once the combined bounds require it.
  let left = -.65, right = .65, bottom = -.9, top = .9;
  function fit(point: Point, weight: number) {
    const [x, y] = plane(point);
    left = Math.min(left, (x - cx - .175) * weight);
    right = Math.max(right, (x - cx + .175) * weight);
    bottom = Math.min(bottom, (y - cy - .175) * weight);
    top = Math.max(top, (y - cy + .175) * weight);
  }
  function weight(t: number) {
    const age = time - t;
    const u = age > 0 ? (age - .12) / .4 : (-age - .06) / .24;
    return u <= 0 ? 1 : 1 - u * u * (3 - 2 * u);
  }
  const start = Math.max(track.times[0] - .06, time - .52);
  const end = Math.min(track.times.at(-1)! + .06, time + .30);
  function includeBody({ pose }: PassTrack) {
    for (let i = lowerBound(pose, start); i < pose.length && pose[i].t <= end; i++) {
      const w = weight(pose[i].t);
      for (const joint of pose[i].joints) fit(joint, w);
    }
  }
  function includeBall({ ball, run }: PassTrack) {
    for (let i = lowerBound(ball, start); i < ball.length && ball[i].t <= end; i++) {
      if (observedOnly ? !ball[i].observed : run && ball[i].observed === false) continue;
      fit(ball[i].point, weight(ball[i].t));
    }
  }
  function fitScale() {
    return Math.min(normal, (width - 26) / (right - left), (height - 28) / (top - bottom));
  }
  includeBody(track);
  if (reference) includeBody(reference);
  const bodies = { left, right, bottom, top, scale: fitScale() };
  includeBall(track);
  if (reference) includeBall(reference);
  // An outlying ball must never shrink the bodies indefinitely or pan their
  // feet out of the frame. Both full poses take priority over a distant shot.
  const scale = Math.min(bodies.scale, Math.max(normal / 3, fitScale()));
  const dx = (width - 26) / (2 * scale), dy = (height - 28) / (2 * scale);
  const x = Math.min(left + dx, Math.max(0, right - dx));
  const y = Math.min(bottom + dy, Math.max(0, top - dy));
  return { cx: cx + Math.min(bodies.left + dx, Math.max(x, bodies.right - dx)),
    cy: cy + Math.min(bodies.bottom + dy, Math.max(y, bodies.top - dy)), scale };
}
