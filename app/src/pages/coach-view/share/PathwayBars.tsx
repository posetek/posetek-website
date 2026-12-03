import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChartCheckpoint } from "./ChartCheckpoint";
import type { OrganizationSeries } from "./reportData";

type AgeGroup = Omit<OrganizationSeries["groups"][number], "status"> & {
  status?: OrganizationSeries["groups"][number]["status"];
};
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const gaps = { unavailable: "No published mean", "small-group": "Mean not reported", incompatible: "Different protocol" };

export function PathwayBars({ groups, unit, basis, teamMean, label, seriesKey }: {
  groups: AgeGroup[]; unit: OrganizationSeries["unit"]; basis: OrganizationSeries["ageBasis"];
  teamMean: number | null; label: string; seriesKey: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const hint = useId();
  useLayoutEffect(() => {
    const scroll = viewport.current;
    if (!scroll || scroll.scrollWidth <= scroll.clientWidth + 1) return;
    const bounds = scroll.getBoundingClientRect();
    const bars = Array.from(scroll.querySelectorAll<HTMLElement>(".cr-age-bar"));
    const centers = bars.map(bar => {
      const rect = bar.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
    // Start a new series on measured data when the current window is entirely
    // gaps. Manual scrolling stays in charge until the series changes again.
    if (centers.length && !centers.some(center => center >= bounds.left && center <= bounds.right)) {
      scroll.scrollLeft += centers[0] - bounds.left - bounds.width / 2;
    }
  }, [groups]);
  useEffect(() => {
    const scroll = viewport.current;
    if (!scroll || !grid.current) return;
    const measure = () => setOverflows(scroll.scrollWidth > scroll.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, []);
  const rows = groups.map(group => ({ ...group, status: group.status ?? "published" }));
  const highest = Math.max(0, teamMean ?? 0, ...rows.map(row => row.status === "published" ? row.mean ?? 0 : 0));
  const increment = highest > 0 ? 10 ** Math.floor(Math.log10(highest)) / 2 : 1;
  const ceiling = highest > 0 ? Math.ceil(highest / increment) * increment : 1;
  return <>
    <div className="cr-age-plot">
      <div className="cr-age-ruler" aria-hidden="true">
        {(highest > 0 ? [0, .5, 1] : [0]).map(ratio =>
          <span key={ratio} style={{ bottom: ratio * 100 + "%" }}>{numbers.format(ratio * ceiling)}</span>)}
      </div>
      <div ref={viewport} className="cr-age-scroll" role="region" aria-label={label} aria-describedby={overflows ? hint : undefined} tabIndex={overflows ? 0 : undefined}
        onKeyDown={event => {
          if (!overflows || event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey ||
              (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          const plot = event.currentTarget;
          const step = (grid.current?.offsetWidth ?? plot.clientWidth) / Math.max(1, groups.length);
          plot.scrollLeft += event.key === "ArrowRight" ? step : -step;
        }}>
        <div ref={grid} className="cr-age-grid" style={{ minWidth: rows.length * 4.8 + "rem" }}>
          <ul className="cr-age-columns" aria-label={label}>
            {rows.map(({ age, mean, count, status }) => <li className="cr-age-column" key={age} data-age={age} data-status={status}>
              <div className="cr-age-label">
                <b>{basis === "team-band" ? "U" : "Age "}{age}</b>
                <small>{count == null ? "Count unavailable" : count + (count === 1 ? " player" : " players")}</small>
              </div>
              {status === "published" && mean != null
                ? <div className="cr-age-bar" style={{ height: mean / ceiling * 100 + "%" }}>
                    <ChartCheckpoint key={seriesKey} fraction={mean / ceiling}/>
                    <strong className="cr-age-value">{numbers.format(mean)} {unit}</strong>
                  </div>
                : <span className="cr-age-gap">{status === "published" ? gaps.unavailable : gaps[status]}</span>}
            </li>)}
          </ul>
          {teamMean != null && <div aria-hidden="true" className="cr-average-line" style={{ bottom: teamMean / ceiling * 100 + "%" }}/>}
        </div>
      </div>
    </div>
    {overflows && <p className="cr-age-scroll-hint" id={hint}>Scroll sideways for more ages.</p>}
  </>;
}
