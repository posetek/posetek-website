import samples from "./station-tracks.json";

export type TechniqueTest = keyof typeof samples;
type Point = [number, number, number];
type Track = { body: Point[]; ball: Point; estimated: boolean };
export type Orbit = { yaw: number; tilt: number };
export const fps = 60;

// Each row is 17 body landmarks followed by one ball center, in millimetres.
function decode(row: number[], estimated = false): Track {
  const point = (i: number): Point => [row[i] / 1000, row[i + 1] / 1000, row[i + 2] / 1000];
  return { body: Array.from({ length: 17 }, (_, i) => point(i * 3)), ball: point(51), estimated };
}

export function loadReplay(test: TechniqueTest) {
  return samples[test].map(([player, pro, estimate]) =>
    ({ player: decode(player as number[], estimate === 1), pro: decode(pro as number[]) }));
}
type Replay = ReturnType<typeof loadReplay>;

// Goal corners from the shooting calibration. The passing and dribbling gates
// use the four markers on the 4 m line from the station protocol.
const goal: Point[] = [[-3.477, 7.754, 0], [3.342, 7.754, 0], [3.342, 7.754, 2.117], [-3.477, 7.754, 2.117]];
const gates: Point[] = [-1.75, -.75, .75, 1.75].map(x => [x, 4, 0]);
const edges = [[1,2], [1,3], [3,5], [2,4], [4,6], [1,7], [2,8], [7,8], [7,9], [8,10],
  [9,11], [10,12], [11,13], [12,14], [13,15], [14,16], [11,15], [12,16]];
export const views = {
  shooting: { yaw: 34, tilt: 13, preview: 27 },
  passing: { yaw: 45, tilt: 20, preview: 69 },
  dribbling: { yaw: 62, tilt: 26, preview: 142 },
};

// On narrow screens look down the course so the same full path leaves
// room for a larger athlete. Keep the camera fixed once the visitor rotates it.
const portrait: Record<TechniqueTest, Orbit> = {
  shooting: { yaw: 5, tilt: 15 },
  passing: { yaw: 26, tilt: 17 },
  dribbling: { yaw: 137, tilt: 25 },
};
export function initialView(test: TechniqueTest, width: number, height: number) {
  return width < height * 1.65 ? portrait[test] : views[test];
}

function mix(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// One fixed fit for both athletes and the entire recorded path. Refit only
// when the viewport or orbit changes, never when scrubbing or toggling Pro.
export function replayCamera(test: TechniqueTest, replay: Replay, orbit: Orbit, width: number, height: number) {
  const yaw = orbit.yaw * Math.PI / 180, tilt = orbit.tilt * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(tilt), v = Math.sin(tilt);
  const target = test === "shooting" ? 2.95 : 1.25;
  const distance = test === "shooting" ? 8 : 7;
  function lens([x,y,z]: Point) {
    const depth = c * (y - target) - s * x;
    const k = distance / Math.max(.1, distance + depth * u - (z - .8) * v);
    return { x: (c * x + s * (y - target)) * k, y: (-depth * v - (z - .8) * u) * k, k };
  }
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  function include(p: Point) {
    const { x, y, k } = lens(p);
    const radius = .14 * k;
    left = Math.min(left, x - radius);
    right = Math.max(right, x + radius);
    top = Math.min(top, y - radius);
    bottom = Math.max(bottom, y + radius);
  }
  for (const { player, pro } of replay) {
    for (const t of [player, pro]) {
      t.body.forEach(include);
      include(t.ball);
    }
  }
  (test === "shooting" ? goal : gates).forEach(include);
  const scale = Math.min((width - 24) / (right - left), (height - 18) / (bottom - top));
  return (p: Point) => {
    const { x, y, k } = lens(p);
    return { x: width / 2 + (x - (left + right) / 2) * scale,
      y: height / 2 + (y - (top + bottom) / 2) * scale, scale: k * scale };
  };
}

export function drawReplay(canvas: HTMLCanvasElement, project: ReturnType<typeof replayCamera>,
  test: TechniqueTest, replay: Replay, index: number, compare: boolean) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = ctx.lineJoin = "round";

  function line(a: Point, b: Point, color: string, weight = 1) {
    const p = project(a), q = project(b);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.lineWidth = weight;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function dot(p: Point, radius: number, fill: string, rim?: string, weight = 1) {
    const { x, y } = project(p);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  const green = "#163e33", orange = "#f07835", purple = "#7852ba";
  for (let x = -9; x <= 9; x++) line([x,-6,0], [x,11,0], "#194f3d14");
  for (let y = -6; y <= 11; y++) line([-9,y,0], [9,y,0], "#194f3d14");
  line([-4,0,0], [4,0,0], "#163e336b", 1.4);
  if (test === "shooting") {
    const [a,b,c,d] = goal;
    for (let i = 1; i < 24; i++) line(mix(a,b,i/24),mix(d,c,i/24),"#163e3330", .7);
    for (let i = 1; i < 8; i++) line(mix(a,d,i/8),mix(b,c,i/8),"#163e3330", .7);
    for (let i = 0; i < 4; i++) line(goal[i],goal[(i+1)%4],"#163e3399", i ? 2 : 1);
  } else {
    line(gates[0],gates[3],"#163e3370",1.4);
    for (const p of gates) {
      const cap: Point = [p[0], p[1], .16];
      const radius = Math.max(2, project(p).scale * .05);
      line(p, cap, green, radius);
      dot(cap, radius, "#b7f34a", green);
    }
  }

  function athlete(key: "pro" | "player") {
    const { body, ball, estimated } = replay[index][key];
    const pro = key === "pro", tint = pro ? purple : green;
    const midpoint = mix(body[7], body[8], .5), shoulders = mix(body[1], body[2], .5);
    const bone = Math.max(1.8, project(midpoint).scale * .04);
    const floor = ([x,y]: Point): Point => [x,y,0];
    for (const [a,b] of edges) line(floor(body[a]), floor(body[b]), "#163e3312", bone);
    // Draw each uninterrupted part in a single path so the dash cadence
    // survives sampling at 60 Hz, including short dribble segments.
    const trail = (gap: boolean) => {
      ctx.beginPath();
      for (let i = 1; i <= index; i++) {
        const a = replay[i-1][key], b = replay[i][key];
        if ((a.estimated || b.estimated) !== gap) continue;
        const p = project(a.ball), q = project(b.ball);
        if (i === 1 || (replay[i-2][key].estimated || a.estimated) !== gap) ctx.moveTo(p.x,p.y);
        ctx.lineTo(q.x,q.y);
      }
      ctx.strokeStyle = pro ? purple : orange;
      ctx.setLineDash(gap ? [3,4] : []);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    trail(false);
    if (test === "dribbling" && !pro) trail(true);
    line(body[0], shoulders, tint, bone);
    line(shoulders, midpoint, tint, bone);
    for (const [a,b] of edges) line(body[a], body[b], pro || b % 2 ? tint : "#368464", bone);
    for (const [i,p] of body.entries()) {
      if (!i) dot(p, Math.max(4, project(p).scale * .096), tint);
      else dot(p, Math.max(1.75, bone * .7), pro ? "#e8dafa" : "#b7f34a", tint, Math.max(1, bone * .28));
    }
    const radius = Math.max(4.5, project(ball).scale * .11);
    dot(floor(ball), radius * .76, "#163e332b");
    ctx.setLineDash(estimated ? [3,3] : []);
    dot(ball, radius, pro ? purple : estimated ? "#fff3dd" : orange, pro ? "#fff" : "#9c4415", 1.4);
    ctx.setLineDash([]);
  }
  if (compare) {
    ctx.globalAlpha = .6;
    athlete("pro");
    ctx.globalAlpha = 1;
  }
  athlete("player");
}
