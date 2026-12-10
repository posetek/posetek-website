import type { BarElement, Chart, Plugin } from "chart.js";
import { onLeaderEntry } from "./leaderMotion";

// Match the Track Notes split chart: a 320 ms draw, with six stagger steps.
const drawMs = 320;
const staggerMs = 51;
const lastStep = 6;
type Entry = { elapsed: number; clipped: boolean; dispose: () => void };
const entrances = new WeakMap<Chart, Entry>();
const presented = new WeakMap<HTMLCanvasElement, string>();

function progress(elapsed: number, index: number) {
  const time = Math.max(0, Math.min(1, (elapsed - Math.min(index, lastStep) * staggerMs) / drawMs));
  return 1 - (1 - time) ** 3;
}

export const leaderChartEntry: Plugin = {
  id: "leaderChartEntry",
  afterInit(chart) {
    const canvas = chart.canvas;
    // Chart.js instances can be recreated around the same canvas on ordinary
    // React renders. A change of daily display series is a new chart view.
    const series = JSON.stringify(chart.data.datasets.map(dataset => dataset.label ?? ""));
    if (presented.get(canvas) === series) return;
    let frame = 0;
    const entry = { elapsed: -1, clipped: false, dispose: () => {} };
    entrances.set(chart, entry);
    const settle = () => {
      cancelAnimationFrame(frame);
      entry.elapsed = -1;
      presented.set(canvas, series);
      if (chart.attached) chart.draw();
    };
    const stopWatching = onLeaderEntry(canvas, () => {
      presented.set(canvas, series);
      const start = performance.now();
      const lastBar = chart.getDatasetMeta(0).type === "bar" ? Math.max(0, (chart.data.labels?.length ?? 1) - 1) : 0;
      const duration = drawMs + Math.min(lastStep, lastBar) * staggerMs;
      const tick = (now: number) => {
        entry.elapsed = now - start;
        if (entry.elapsed >= duration) { settle(); return; }
        chart.draw();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, settle);
    entry.dispose = () => { stopWatching(); cancelAnimationFrame(frame); };
  },
  beforeDatasetDraw(chart, { meta }) {
    const entry = entrances.get(chart);
    if (!entry || entry.elapsed < 0) return;
    const { ctx, chartArea } = chart;
    ctx.save();
    entry.clipped = true;
    ctx.beginPath();
    if (meta.type === "bar") {
      const horizontal = meta.iScale?.axis === "y";
      meta.data.forEach((item, index) => {
        const { x, y, width, height, base } = (item as BarElement).getProps(["x", "y", "width", "height", "base"], true);
        const portion = progress(entry.elapsed, index);
        if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return;
        if (horizontal) ctx.rect(base, y - height / 2 - 1, (x - base) * portion, height + 2);
        else ctx.rect(x - width / 2 - 1, base, width + 2, (y - base) * portion);
      });
    } else {
      ctx.rect(chartArea.left - 4, chartArea.top - 4, (chartArea.width + 8) * progress(entry.elapsed, 0), chartArea.height + 8);
    }
    ctx.clip();
  },
  afterDatasetDraw(chart) {
    const entry = entrances.get(chart);
    if (entry?.clipped) {
      chart.ctx.restore();
      entry.clipped = false;
    }
  },
  beforeDestroy(chart) {
    entrances.get(chart)?.dispose();
    entrances.delete(chart);
  },
};
