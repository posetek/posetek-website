/* eslint-disable @typescript-eslint/no-explicit-any */
import { finiteNumber } from "./result-values";
import type { ReplayTracking } from "./replay-tracking";

export type PosePoint = { x: number | null; y: number | null; visibility?: number | null };
export function poseFrames(raw: any, meta: any = {}): PosePoint[][] {
  const source = Array.isArray(raw) ? raw : Array.isArray(raw?.frames) ? raw.frames : [];
  const pixels = ["pixel", "pixels"].includes(meta.coordinateSpace || meta.poseCoordinateSpace);
  const width = finiteNumber(meta.videoDisplayWidth ?? meta.videoWidth ?? meta.imageWidth ?? meta.frameWidth ?? meta.width);
  const height = finiteNumber(meta.videoDisplayHeight ?? meta.videoHeight ?? meta.imageHeight ?? meta.frameHeight ?? meta.height);
  return source.map((frame: any) => {
    const points = Array.isArray(frame) ? frame : frame?.landmarks || frame?.pose || [];
    const layout = String(meta.keypointLayout ?? meta.poseLayout ?? "").toLowerCase();
    const coco = layout.includes("coco") || (!layout.includes("mediapipe") && points.length === 17);
    return (Array.isArray(points) ? points : []).map((point: any) => {
      let x = finiteNumber(Array.isArray(point) ? point[0] : point?.x);
      let y = finiteNumber(Array.isArray(point) ? point[1] : point?.y);
      const visibilityIndex = Array.isArray(point) ? (point.length >= 4 ? 3 : coco && point.length >= 3 ? 2 : -1) : -1;
      const visibilityPresent = Array.isArray(point) ? visibilityIndex >= 0 : point != null && (Object.hasOwn(point, "visibility") || Object.hasOwn(point, "confidence"));
      const visibility = finiteNumber(Array.isArray(point) ? point[visibilityIndex] : Object.hasOwn(point ?? {}, "visibility") ? point.visibility : point?.confidence);
      if (pixels) { x = x !== null && width && width > 0 ? x / width : null; y = y !== null && height && height > 0 ? y / height : null; }
      if (x === null || y === null || x < 0 || x > 1 || y < 0 || y > 1 || (visibilityPresent && (visibility === null || visibility < 0.1 || visibility > 1))) return { x: null, y: null, visibility };
      return { x, y, visibility };
    });
  });
}

export interface Timeline { times: number[]; source: "timestamps" | "fps" | "unavailable" }
export function poseTimeline(meta: any, count: number): Timeline {
  const milliseconds = Array.isArray(meta.frameTimestampsMs);
  const raw = milliseconds ? meta.frameTimestampsMs : meta.frameTimestampsSeconds ?? meta.frameTimestamps;
  if (Array.isArray(raw) && raw.length === count && count > 0) {
    const times = raw.map((value: unknown) => { const number = finiteNumber(value); return number === null ? null : number / (milliseconds ? 1000 : 1); });
    if (times.every((time, index) => time !== null && time >= 0 && time <= 86400 && (index === 0 || time > times[index - 1]!))) return { times: times as number[], source: "timestamps" };
  }
  const fps = finiteNumber(meta.framesPerSecond ?? meta.fps ?? meta.frameRate);
  const offset = finiteNumber(meta.videoStartTimeSeconds ?? meta.poseStartTimeSeconds) ?? 0;
  if (fps && fps > 0 && fps <= 1000 && offset >= 0) return { times: Array.from({ length: count }, (_, index) => offset + index / fps), source: "fps" };
  return { times: [], source: "unavailable" };
}
export function frameAtTime(timeline: Timeline, seconds: number): number {
  if (!timeline.times.length) return 0;
  let low = 0, high = timeline.times.length - 1;
  while (low < high) { const middle = Math.ceil((low + high) / 2); if (timeline.times[middle] <= seconds) low = middle; else high = middle - 1; }
  return low;
}
/**
 * The picture's size: saved with the rep, else read off an ArUco marker (its pixel position over its
 * normalized one — the jump stations save no picture size), else the recording's header.
 */
export function pictureSize(meta: Record<string, any>, video: { width: number; height: number } | null = null, extraMarkers: any[] = []): { width: number; height: number } | null {
  const width = finiteNumber(meta.videoDisplayWidth ?? meta.frameWidth ?? meta.videoWidth ?? meta.imageWidth);
  const height = finiteNumber(meta.videoDisplayHeight ?? meta.frameHeight ?? meta.videoHeight ?? meta.imageHeight);
  if (width && height && width > 0 && height > 0) return { width, height };
  for (const raw of [...(Array.isArray(meta.arucoMarkers) ? meta.arucoMarkers : []), ...extraMarkers]) {
    const pixel = raw?.centerPixel, normal = raw?.centerNormalized;
    const px = finiteNumber(pixel?.x), py = finiteNumber(pixel?.y), nx = finiteNumber(normal?.x), ny = finiteNumber(normal?.y);
    if (px === null || py === null || nx === null || ny === null || nx < .05 || ny < .05) continue;
    const size = { width: Math.round(px / nx), height: Math.round(py / ny) };
    if (size.width > 100 && size.height > 100 && size.width < 10000 && size.height < 10000) return size;
  }
  return video && video.width > 0 && video.height > 0 ? { width: video.width, height: video.height } : null;
}

export function contentRect(width: number, height: number, sourceWidth: number, sourceHeight: number) {
  if (!(sourceWidth > 0 && sourceHeight > 0)) return { x: 0, y: 0, width, height };
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  return { x: (width - sourceWidth * scale) / 2, y: (height - sourceHeight * scale) / 2, width: sourceWidth * scale, height: sourceHeight * scale };
}

type HorizontalSpan = { left: number; right: number; center: number };
export interface AthleteFraming {
  top: number;
  bottom: number;
  left: number;
  right: number;
  widest: number;
  path: HorizontalSpan[];
}

/** One scale and vertical baseline for the whole attempt, so crouching and jumping stay visible.
 * Only the horizontal view follows a run. Precompute it so scrubbing and playback agree. */
export function athleteFraming(frames: PosePoint[][], tracking?: ReplayTracking | null): AthleteFraming | null {
  let top = 1, bottom = 0, left = 1, right = 0, widest = 0;
  const path: HorizontalSpan[] = [];
  const count = tracking?.frames.length ?? frames.length;
  for (let i = 0; i < count; i++) {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    if (tracking) {
      const box = tracking.frames[i].person;
      if (!box) continue;
      x0 = Math.max(0, box.x); x1 = Math.min(1, box.x + box.w);
      y0 = Math.max(0, box.y); y1 = Math.min(1, box.y + box.h);
    } else {
      for (const p of frames[i] ?? []) {
        if (!visiblePoint(p)) continue;
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      }
    }
    if (x0 >= x1 || y0 >= y1) continue;
    top = Math.min(top, y0); bottom = Math.max(bottom, y1);
    left = Math.min(left, x0); right = Math.max(right, x1);
    widest = Math.max(widest, x1 - x0);
    // Interpolate the camera across missing detections, never the underlying pose.
    const center = (x0 + x1) / 2;
    const last = path.length - 1, from = path[last]?.center ?? center;
    for (let j = last + 1; j < i; j++) {
      const x = from + (center - from) * (j - last) / (i - last);
      path.push({ left: x, right: x, center: x });
    }
    path.push({ left: x0, right: x1, center });
  }
  if (!path.length) return null;
  while (path.length < count) path.push({ ...path[path.length - 1] });

  // The ball can still be visible during a gap in player tracking. Keep both in the crop
  // without making the camera follow the ball instead of the player.
  tracking?.frames.forEach(({ ball }, i) => {
    if (!ball || ball.x >= 1 || ball.y >= 1 || ball.x + ball.w <= 0 || ball.y + ball.h <= 0) return;
    const sample = path[i];
    sample.left = Math.min(sample.left, Math.max(0, ball.x));
    sample.right = Math.max(sample.right, Math.min(1, ball.x + ball.w));
    top = Math.min(top, Math.max(0, ball.y));
    bottom = Math.max(bottom, Math.min(1, ball.y + ball.h));
    left = Math.min(left, sample.left); right = Math.max(right, sample.right);
    widest = Math.max(widest, sample.right - sample.left);
  });

  // Smooth forward and backward to reduce stride jitter without trailing the runner.
  for (const step of [1, -1]) {
    let previous: number | undefined;
    for (let i = step === 1 ? 0 : path.length - 1; i >= 0 && i < path.length; i += step) {
      const sample = path[i];
      if (previous !== undefined) sample.center += (previous - sample.center) * 0.75;
      previous = sample.center;
    }
  }
  return { top, bottom, left, right, widest, path };
}

export function visiblePoint(p?: PosePoint): p is PosePoint & { x: number; y: number } {
  return !!p && p.x !== null && p.y !== null && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility == null || p.visibility >= .1);
}

export function athleteRect(width: number, height: number, base: ReturnType<typeof contentRect>, focus: AthleteFraming, frame: number) {
  const sample = focus.path[frame];
  if (!sample || !width || !height) return base;
  // Leave at least 8% above and below the full vertical movement, with a 6x limit on distant recordings.
  const zoom = Math.min(6, height * .84 / (base.height * (focus.bottom - focus.top)), width * .80 / (base.width * focus.widest));
  if (!(zoom > 1)) return base;
  const w = base.width * zoom, h = base.height * zoom;
  // Only pan for the portion of the run that would exceed the middle 72% of the stage.
  const center = (focus.left + focus.right) / 2;
  const travel = focus.right - focus.left - focus.widest;
  const room = Math.max(0, width * .72 / w - focus.widest);
  const pan = travel > room ? 1 - room / travel : 0;
  const target = width / 2 - (center + (sample.center - center) * pan) * w;
  // Constrain the smoothed camera to keep the current frame's extremities visible.
  const x = Math.max(width * .07 - sample.left * w, Math.min(width * .93 - sample.right * w, target));
  const y = height / 2 - (focus.top + focus.bottom) / 2 * h;
  // At the edges of a recording, stop panning before exposing space outside the source.
  const offset = (start: number, size: number, stage: number) => size <= stage ? (stage - size) / 2 : Math.max(stage - size, Math.min(0, start));
  return { x: offset(x, w, width), y: offset(y, h, height), width: w, height: h };
}
