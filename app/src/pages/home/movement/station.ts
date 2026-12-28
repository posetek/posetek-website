import type { PoseViewport } from "../pose-demo";
import type recordings from "./recorded-movement.json";
import { recordingBounds } from "./framing";

type Sequence = typeof recordings.sequences[number];
type Point = number[];
type View = Pick<PoseViewport, "width" | "height">;
const midpoint = (a: Point, b: Point) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const hip = (points: Point[]) => midpoint(points[23], points[24]);
const plantedFoot = (points: Point[]) => points.slice(29).reduce((a, b) => a[1] > b[1] ? a : b);
const ink = "#163e33";
const green = "#368464";
const orange = "#f07835";

/** The tags are visual guides only. Never infer calibration or results from them. */
export function stationGuides(rep: Sequence) {
  if (rep.calibration) {
    const markers = rep.calibration.markers.map(({ corners }) => midpoint(corners[2], corners[3]));
    const baseline = rep.calibration.baseline;
    return { markers, ground: baseline ? [baseline.start, baseline.end] : markers, source: "capture" };
  }
  if (rep.overlays) {
    const { takeoffX, landingX, groundY } = rep.overlays;
    const markers = [[takeoffX, groundY], [landingX, groundY]];
    return { markers, ground: markers, source: "takeoff-landing" };
  }
  if (rep.verticalJump) {
    const { groundY } = rep.verticalJump;
    const markers = [[plantedFoot(rep.frames[0])[0], groundY]];
    return { markers, ground: markers, source: "jump-ground" };
  }
  // The change-of-direction file contains the start and turn frame indices,
  // but no calibration capture. Draw the course through the planted feet.
  const markers = [plantedFoot(rep.frames[rep.markers.start!]), plantedFoot(rep.frames[rep.markers.turn!])];
  return { markers, ground: markers, source: "foot-contact" };
}

// Average overlapping windows that all include the current frame. This gives a
// smooth pullback at ball contact without dropping the departing shot.
function shotFraming(rep: Sequence, aspect: number) {
  const spans = rep.frames.map((points, index) => {
    const xs = points.map(p => p[0] * aspect);
    for (const marker of rep.calibration?.markers ?? []) {
      xs.push(...marker.corners.map(p => p[0] * aspect));
    }
    const ball = rep.ball?.[index];
    if (ball) xs.push(ball.x * aspect - ball.radius, ball.x * aspect + ball.radius);
    return [Math.min(...xs), Math.max(...xs)];
  });
  const windows = spans.map((_, i) => {
    const region = spans.slice(Math.max(0, i - 7), i + 8);
    return [Math.min(...region.map(pair => pair[0])), Math.max(...region.map(pair => pair[1]))];
  });
  return spans.map((_, i) => {
    const region = windows.slice(Math.max(0, i - 7), i + 8);
    const average = (side: number) => region.reduce((sum, pair) => sum + pair[side], 0) / region.length;
    const left = average(0), right = average(1);
    return { center: (left + right) / 2, span: right - left };
  });
}

/** Track long runs at a legible scale, keeping a fixed course overview below.
 * Only the camera position is eased. Every joint and ball is projected as-is. */
export function stationCamera(rep: Sequence, aspect: number) {
  const bounds = recordingBounds(rep, aspect);
  const shots = rep.key === "shooting" ? shotFraming(rep, aspect) : null;
  const { minX, maxX, minY, maxY } = bounds;
  const track = ["sprint", "dribbling", "changeOfDirection"].includes(rep.key);
  const centers = rep.frames.map(points => hip(points)[0] * aspect);
  const targets = centers.map((_, index) => {
    const nearby = centers.slice(Math.max(0, index - 6), index + 7);
    return nearby.reduce((sum, x) => sum + x, 0) / nearby.length;
  });
  const reach = Math.max(...rep.frames.map((points, index) => {
    const distance = (x: number) => Math.abs(x * aspect - targets[index]);
    const ball = rep.ball?.[index];
    return Math.max(...points.map(p => distance(p[0])), ball ? distance(ball.x) + ball.radius : 0);
  }));
  const { markers, ground } = stationGuides(rep);
  return ({ width, height }: View, index: number) => {
    const usable = Math.max(1, width - 36);
    const span = shots?.[index].span ?? (track ? 2 * reach : maxX - minX);
    const scale = Math.min((track ? 0.68 : 0.74) * height / (maxY - minY), usable / span);
    const centerX = shots?.[index].center ?? (track ? targets[index] : (minX + maxX) / 2);
    const anchor = width / 2 - centerX * scale;
    const top = height * (track ? 0.425 : 0.48) - (minY + maxY) * scale / 2;
    const project = ([x, y]: Point) => [anchor + x * aspect * scale, top + y * scale];
    const [a, b] = ground.map(project);
    const gradient = b ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
    const groundAt = (x: number) => a[1] + gradient * (x - a[0]);
    const courseX = (x: number) => 18 + (aspect * x - minX) * usable / (maxX - minX);
    return { project, groundAt, courseX, markers, track, scale, anchor };
  };
}

const limbs = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
];
const details = [
  [15, 17], [15, 19], [17, 19], [16, 18], [16, 20], [18, 20],
  [27, 29], [27, 31], [29, 31], [28, 30], [28, 32], [30, 32],
];

export function createStationRenderer(rep: Sequence, aspect: number) {
  const camera = stationCamera(rep, aspect);
  const hips = rep.frames.map(hip);
  const stature = Math.max(...rep.frames.map(points => {
    const ys = points.map(p => p[1]);
    return Math.max(...ys) - Math.min(...ys);
  }));
  return (ctx: CanvasRenderingContext2D, index: number, view: PoseViewport) => {
    const { width, height, ratio } = view;
    const { project, groundAt, courseX, markers, track, scale, anchor } = camera(view, index);
    const size = Math.min(5.5, Math.max(2.25, stature * scale * 0.023));
    const points = rep.frames[index].map(project);

    const line = (a: Point, b: Point, color: string, weight: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    };
    const dot = (p: Point, radius: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p[0], p[1], radius, 0, Math.PI * 2);
      ctx.fill();
    };
    const tag = ([x, y]: Point, side: number) => {
      const unit = side / 6;
      ctx.save();
      ctx.translate(x - side / 2, y - side);
      ctx.fillStyle = "#fff";
      ctx.fillRect(-1.5, -1.5, side + 3, side + 3);
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, side, side);
      ctx.fillStyle = "#fff";
      for (const [col, row] of [[1, 1], [3, 1], [4, 1], [2, 2], [4, 2], [3, 3], [4, 3], [3, 4]]) {
        ctx.fillRect(col * unit, row * unit, unit, unit);
      }
      ctx.restore();
    };

    ctx.save();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // A subtle, moving field grid gives the tracking camera a fixed reference.
    const step = Math.max(28, scale * stature * 0.34);
    for (let x = anchor % step; x < width + step; x += step) {
      line([x, 0], [x, groundAt(x)], "#163e330b", 1);
      line([x, groundAt(x)], [x, groundAt(x) + 5], "#163e3366", 1);
    }
    for (let y = step; y < height; y += step) {
      line([0, groundAt(0) - y], [width, groundAt(width) - y], "#163e330b", 1);
    }
    line([0, groundAt(0)], [width, groundAt(width)], "#52856f", 1.6);
    markers.forEach(p => tag(project(p), Math.max(15, size * 4)));
    if (track) {
      const y = height - 14;
      line([18, y], [width - 18, y], "#163e3336", 2);
      markers.forEach(p => tag([courseX(p[0]), y + 6], 12));
      const x = courseX(hips[index][0]);
      dot([x, y], 6, ink);
      dot([x, y], 3.5, "#b7f34a");
    }
    const jump = rep.verticalJump;
    if (jump) {
      const center = project(jump.com[index]);
      const base = project([0, jump.baselineY])[1];
      const x = width * 0.8;
      line([x, base], [x, center[1]], green, 2);
      for (const y of [base, center[1]]) line([x - 5, y], [x + 5, y], green, 2);
      ctx.setLineDash([3, 4]);
      line(center, [x, center[1]], green, 1);
      ctx.setLineDash([]);
    }
    const path = jump?.com ?? rep.overlays?.com ?? hips;
    const start = Math.max(0, index - Math.round((rep.fps ?? 60) * 0.38));
    for (let i = start + 1; i <= index; i++) {
      ctx.globalAlpha = (i - start) / (index - start);
      line(project(path[i - 1]), project(path[i]), "#368464ad", size * 0.65);
      const a = rep.ball?.[i - 1];
      const b = rep.ball?.[i];
      if (a && b) line(project([a.x, a.y]), project([b.x, b.y]), orange, size * 0.8);
    }
    ctx.globalAlpha = 1;

    // Render recorded joints at one uniform scale on both axes.
    const head = midpoint(points[7], points[8]);
    const neck = midpoint(points[11], points[12]);
    line(neck, head, ink, size);
    // Use the ear-to-nose direction for a small facing indicator.
    const angle = Math.atan2(points[0][1] - head[1], points[0][0] - head[0]);
    dot(head, size * 2.25, ink);
    dot([head[0] + Math.cos(angle) * size * 2.1, head[1] + Math.sin(angle) * size * 2.1], size * 0.7, ink);
    for (const [from, to] of details) line(points[from], points[to], ink, size * 0.55);
    for (const [from, to] of limbs) line(points[from], points[to], from % 2 ? green : ink, size);
    for (const joint of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      dot(points[joint], size * 0.96, ink);
      dot(points[joint], size * 0.58, "#b7f34a");
    }
    if (jump || rep.overlays) {
      dot(project(path[index]), size * 1.2, ink);
      dot(project(path[index]), size * 0.72, "#b7f34a");
    }
    const ball = rep.ball?.[index];
    if (ball) {
      const center = project([ball.x, ball.y]);
      dot(center, ball.radius * scale + 1, "#9f4818");
      dot(center, ball.radius * scale, orange);
    }
    ctx.restore();
  };
}
