import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import Chart from "chart.js/auto";
import { useChartSurface } from "./chartAppearance";
import { CHART_THEME, chartColor } from "./chartTheme";

export interface BreakdownSlice { key: string; label: string; value: number; color?: string }
export function sliceColor(slice: BreakdownSlice, index: number) { return slice.color || chartColor(slice.key, index); }

export function AboutNumbers({ children }: { children: ReactNode }) {
  return <details className="insights-about"><summary>About these numbers</summary><div>{children}</div></details>;
}

/** Chart interactions and the visible table invoke the same filter action. */
export function BreakdownChart({ title, slices, selected, onSelect, note, unit = "players" }: {
  title: string; slices: BreakdownSlice[]; selected?: string; onSelect?: (key: string) => void; note?: string; unit?: string;
}) {
  const id = useId(), canvas = useRef<HTMLCanvasElement>(null);
  const { axis, barBorder, plugins } = useChartSurface();
  const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
  useEffect(() => {
    if (!canvas.current || !total) return;
    const chart = new Chart(canvas.current, {
      type: "bar", plugins,
      data: { labels: slices.map(slice => slice.label), datasets: [{ data: slices.map(slice => slice.value), backgroundColor: slices.map(sliceColor), ...barBorder, borderRadius: 4, borderSkipped: false, maxBarThickness: 24 }] },
      options: {
        indexAxis: "y", maintainAspectRatio: false, animation: false,
        onClick: (_event, elements) => { if (elements[0] && onSelect) onSelect(slices[elements[0].index].key); },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: item => `${item.formattedValue} ${unit}` } } },
        scales: {
          x: { ...axis, beginAtZero: true, ticks: { ...axis.ticks, precision: 0 }, grid: axis.grid },
          y: { ...axis, ticks: { display: false }, grid: { display: false } },
        },
      },
    });
    return () => chart.destroy();
  }, [slices, total, onSelect, unit, axis, barBorder, plugins]);
  return <section className="insights-card insights-breakdown" aria-labelledby={id}>
    <div className="insights-section-title"><h2 id={id}>{title}</h2>{selected && <button type="button" className="insights-text-button" onClick={() => onSelect?.("")}>Clear filter</button>}</div>
    <div className="insights-breakdown-body">
      <div className={`insights-bars${total ? "" : " empty"}`} style={{ height: Math.max(116, slices.length * 38) }} aria-hidden="true">{total > 0 && <canvas ref={canvas} />}</div>
      <table className="insights-breakdown-table"><caption className="insights-sr-only">{title} breakdown{onSelect ? "; select a category to filter players" : ""}</caption>
        <thead className="insights-sr-only"><tr><th scope="col">Category</th><th scope="col">{unit}</th><th scope="col">Share</th></tr></thead>
        <tbody>{slices.map((slice, index) => <tr key={slice.key} className={selected === slice.key ? "selected" : undefined}>
          <th scope="row">{onSelect ? <button type="button" aria-pressed={selected === slice.key} onClick={() => onSelect(selected === slice.key ? "" : slice.key)}><i aria-hidden="true" style={{ background: sliceColor(slice, index) }} />{slice.label}</button> : <span><i aria-hidden="true" style={{ background: sliceColor(slice, index) }} />{slice.label}</span>}</th>
          <td>{slice.value.toLocaleString()}</td><td>{total ? `${Math.round(slice.value / total * 100)}%` : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {note && <AboutNumbers><p>{note}</p></AboutNumbers>}
    {!total && <p className="insights-note">No matching {unit} in this scope.</p>}
  </section>;
}

export interface ChartSeries { label: string; values: (number | null)[]; color?: string }
export function ActivityChart({ title, labels, series, unit, note, rowLabel = "Week beginning", missingLabel = "Not collected" }: { title: string; labels: string[]; series: ChartSeries[]; unit: string; note?: string; rowLabel?: string; missingLabel?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), id = useId();
  const { axis, barBorder, legend, plugins } = useChartSurface();
  const measured = series.some(row => row.values.some(value => value !== null));
  useEffect(() => {
    if (!canvas.current || !measured) return;
    const chart = new Chart(canvas.current, { type: "bar", plugins, data: { labels, datasets: series.map((row, index) => ({ label: row.label, data: row.values, backgroundColor: row.color || CHART_THEME.series[index], ...barBorder, borderRadius: 4, maxBarThickness: 30 })) },
      options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: series.length > 1, labels: { color: legend, boxWidth: 10 } }, tooltip: { callbacks: { label: item => `${item.dataset.label}: ${item.formattedValue} ${unit}` } } },
        scales: { x: { ...axis, grid: { display: false }, ticks: { ...axis.ticks, maxRotation: 0, autoSkip: true, maxTicksLimit: 9 } }, y: { ...axis, beginAtZero: true, ticks: { ...axis.ticks, precision: 0 } } },
      },
    }); return () => chart.destroy();
  }, [labels, series, measured, unit, axis, barBorder, legend, plugins]);
  return <section className="insights-card" aria-labelledby={id}><div className="insights-section-title"><h2 id={id}>{title}</h2><span>{unit}</span></div>
    {measured ? <div className="insights-chart"><canvas ref={canvas} aria-hidden="true" /></div> : <div className="insights-uncollected"><span className="material-symbols-outlined" aria-hidden="true">schedule</span><strong>{missingLabel}</strong><p>This period has no measured {unit}.</p></div>}
    {note && <AboutNumbers><p>{note}</p></AboutNumbers>}
    <details className="insights-data-table"><summary>View chart data</summary><div className="insights-table-wrap"><table className="insights-table"><caption className="insights-sr-only">{title}</caption><thead><tr><th scope="col">{rowLabel}</th>{series.map(row => <th scope="col" key={row.label}>{row.label} ({unit})</th>)}</tr></thead><tbody>{labels.map((label, index) => <tr key={`${label}:${index}`}><th scope="row">{label}</th>{series.map(row => <td key={row.label}>{row.values[index] === null || row.values[index] === undefined ? missingLabel : row.values[index]!.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>)}</tr>)}</tbody></table></div></details>
  </section>;
}
