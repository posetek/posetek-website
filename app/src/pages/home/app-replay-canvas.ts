import recordings from "./movement/recorded-movement.json";
import { fitRecording, recordingBounds } from "./movement/framing";

export type ReplayKey = "jump" | "broadJump" | "sprint" | "dribbling";
type Point = readonly number[];
type Project = (point: Point) => Point;
type Context = CanvasRenderingContext2D;

const width = 350, height = 367, trackHeight = 82;
const lime = "#7cff18", cyan = "#37d3ff", gold = "#ffcc4d";
const bones = [
  [11, 12], [12, 24], [24, 23], [23, 11],
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

function line(ctx: Context, points: Point[], color: string, stroke: number) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = stroke;
  ctx.stroke();
}

function dot(ctx: Context, [x, y]: Point, radius: number, color: string, outline = false) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function figure(ctx: Context, points: Point[]) {
  ctx.beginPath();
  for (const [a, b] of bones) {
    ctx.moveTo(points[a][0], points[a][1]);
    ctx.lineTo(points[b][0], points[b][1]);
  }
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const p of points) dot(ctx, p, 1.65, lime);
}

function backdrop(ctx: Context) {
  const wash = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, 260);
  wash.addColorStop(0, "#163229");
  wash.addColorStop(1, "#081d16");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  for (let i = -8; i <= 8; i++) {
    const x = width / 2 + i * 22, y = height / 2 + i * 22;
    const color = i % 4 === 0 ? "#ffffff1a" : "#ffffff0c";
    line(ctx, [[x, 0], [x, height]], color, 1);
    line(ctx, [[0, y], [width, y]], color, 1);
  }
}

function ground(ctx: Context, [x1, y1]: Point, [x2, y2]: Point) {
  const slope = (y2 - y1) / (x2 - x1);
  const span = [[0, y1 - x1 * slope], [width, y2 + (width - x2) * slope]];
  line(ctx, span, "#ffcc4d38", 6);
  line(ctx, span, "#ffffff9e", 1.5);
}

function gates(ctx: Context, ends: Point[], top: number) {
  ctx.setLineDash([6, 4]);
  ends.forEach(([x, y], i) => line(ctx, [[x, top], [x, y]], i ? "#ff453acc" : "#30d158cc", 1.5));
  ctx.setLineDash([]);
}

function midpoint([ax, ay]: Point, [bx, by]: Point) {
  return [(ax + bx) / 2, (ay + by) / 2];
}

/** A recorded example, separate from the still iPhone capture. Playback owns the clock. */
export function createReplay(canvas: HTMLCanvasElement, key: ReplayKey) {
  const ctx = canvas.getContext("2d");
  const rep = recordings.sequences.find(sequence => sequence.key === key);
  if (!ctx || !rep) throw new Error("Replay unavailable");
  const { frames, calibration, ball, overlays, verticalJump } = rep;
  const frameCount = frames.length;
  const fps = rep.fps ?? recordings.fps;
  const aspect = rep.sourceAspectRatio ?? recordings.sourceAspectRatio;
  const bounds = recordingBounds(rep, aspect);
  const view = fitRecording(width, height, 1, bounds);
  const centers = overlays?.com ?? verticalJump?.com ?? frames.map(frame => midpoint(frame[23], frame[24]));
  const gateEnds = calibration?.markers.map(({ corners }) => midpoint(corners[2], corners[3]));
  const stageHeight = gateEnds ? height - trackHeight : height;

  // A full-course fit makes the running figure just 34 points tall. Pan a closer
  // view above a fixed course trace. Smooth only the camera, never the samples.
  const targets = centers.map(([x], i) => x + ((ball?.[i]?.x ?? x) - x) * .25);
  const camera = targets.map((_, i) => {
    const window = targets.slice(Math.max(0, i - 5), i + 6);
    return window.reduce((sum, x) => sum + x, 0) / window.length;
  });
  const scale = gateEnds ? (stageHeight - 70) / (bounds.maxY - bounds.minY) : view.scale;
  const course: Project = ([x, y]) => [
    view.offsetX + x * aspect * view.scale,
    height - trackHeight / 2 + (y - (bounds.minY + bounds.maxY) / 2) * view.scale,
  ];

  const draw = (frame: number) => {
    const i = Math.max(0, Math.min(frameCount - 1, Math.floor(frame)));
    const project: Project = ([x, y]) => [
      gateEnds ? width / 2 + (x - camera[i]) * aspect * scale : view.offsetX + x * aspect * scale,
      stageHeight / 2 + (y - (bounds.minY + bounds.maxY) / 2) * scale,
    ];
    ctx.save();
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    backdrop(ctx);

    if (calibration && gateEnds) {
      const ends = gateEnds.map(project);
      ground(ctx, ends[0], ends[1]);
      gates(ctx, ends, 0);
      for (const { corners } of calibration.markers) {
        const polygon = corners.map(project);
        line(ctx, [...polygon, polygon[0]], gold, 1.5);
        for (const point of polygon) dot(ctx, point, 2.5, "#ffe58c");
      }
      ctx.fillStyle = "#061c16cc";
      ctx.fillRect(0, stageHeight, width, trackHeight);
      line(ctx, [[0, stageHeight], [width, stageHeight]], "#ffffff29", 1);
      const markers = gateEnds.map(course);
      line(ctx, markers, "#ffffff75", 1);
      gates(ctx, markers, stageHeight + 14);
      for (const marker of markers) dot(ctx, marker, 2.7, gold);
      line(ctx, centers.slice(0, i + 1).map(course), cyan, 2);
      dot(ctx, course(centers[i]), 4, cyan, true);
    }
    if (overlays) {
      const { groundY, takeoffX, landingX } = overlays;
      const start = project([takeoffX, groundY]), end = project([landingX, groundY]);
      ground(ctx, start, end);
      gates(ctx, [start, end], 0);
      line(ctx, [[start[0], start[1] + 11], [end[0], end[1] + 11]], lime, 1.5);
    }
    if (verticalJump) {
      ground(ctx, project([0, verticalJump.groundY]), project([1, verticalJump.groundY]));
      dot(ctx, project([centers[0][0], verticalJump.baselineY]), 4.5, "#37d3ffbb", true);
    }

    figure(ctx, frames[i].map(project));
    const first = Math.max(0, i - Math.round(fps * (overlays ? 1 / 3 : .25)));
    line(ctx, centers.slice(first, i + 1).map(project), "#37d3ffde", 2);
    dot(ctx, project(centers[i]), 4, cyan, true);
    if (overlays) dot(ctx, project(overlays.foot[i]), 3.5, "#ff9f0a", true);
    const tracked = ball?.[i];
    if (tracked) dot(ctx, project([tracked.x, tracked.y]), tracked.radius * scale, "#ffac24", true);
    ctx.restore();
  };
  return { frameCount, fps, draw, metrics: rep.metrics };
}
