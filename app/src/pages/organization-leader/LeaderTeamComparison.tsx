import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { AboutNumbers } from "../insights/BreakdownChart";
import { availableMetrics, type LeaderReport } from "./leaderReport";
import "./leader-team-comparison.scss";

const count = (value: number | null) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

function CountBar({ value, maximum }: { value: number | null; maximum: number }) {
  return <td>{value === null ? "Unavailable" : <>
    {value.toLocaleString("en-US")}
    <span className="leader-count-track" aria-hidden="true">
      {value > 0 && <i data-leader-bar="" aria-hidden="true" style={{ width: `${value / maximum * 100}%` }}/>}
    </span>
  </>}</td>;
}

export default function LeaderTeamComparison({ report, view }: { report: LeaderReport; view: "players" | "workouts" }) {
  const id = useId();
  const plot = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const showTeams = report.teamId === null && report.teamRows.length > 0;
  useEffect(() => {
    const container = plot.current, table = container?.querySelector("table");
    if (!container || !table) return;
    const measure = () => setScrollable(container.scrollHeight > container.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(table);
    return () => observer.disconnect();
  }, [showTeams]);
  if (!showTeams) return null;
  const players = view === "players";
  const title = players ? "Player activity by team" : "Workout activity by team";
  const rows = report.teamRows.map(row => {
    const metrics = availableMetrics(row);
    return {
      id: row.teamId,
      label: row.teamId === null ? "Unassigned players" : row.teamName,
      primary: count(players ? metrics.activePlayers : metrics.workoutsStarted),
      secondary: count(players ? metrics.roster : metrics.workoutsCompleted),
    };
  }).sort((a, b) => (b.primary ?? -1) - (a.primary ?? -1) || (b.secondary ?? -1) - (a.secondary ?? -1)
    || a.label.localeCompare(b.label, "en") || (a.id ?? "").localeCompare(b.id ?? ""));
  const maximum = rows.reduce((max, row) => Math.max(max, row.primary ?? 0, row.secondary ?? 0), 0);
  const hasUnassigned = rows.some(row => row.id === null);
  const teamCount = rows.length - Number(hasUnassigned);
  return <section className="insights-card leader-team-comparison" aria-labelledby={id}>
    <div className="insights-section-title"><h2 id={id}>{title}</h2>
      <span>{teamCount} {teamCount === 1 ? "team" : "teams"}{hasUnassigned && " + unassigned players"}</span>
    </div>
    <p id={id + "-order"}>{players ? "Most active players first." : "Most workout starts first."}{scrollable && " Scroll to see every row."}</p>
    <div className="leader-team-plot" ref={plot} tabIndex={scrollable ? 0 : undefined} role="region" aria-label={title + " data"} aria-describedby={id + "-order"}>
      <table><caption className="insights-sr-only">{title}</caption>
        <thead><tr><th scope="col">Team</th><th scope="col">{players ? "Active players" : "Started"}</th>
          <th scope="col">{players ? "Rostered players" : "Completed as logged"}</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.id === null ? "unassigned" : "team-" + row.id}
          style={{ "--leader-bar-index": Math.min(index, 6) } as CSSProperties}>
          <th scope="row">{row.label}</th><CountBar value={row.primary} maximum={maximum}/><CountBar value={row.secondary} maximum={maximum}/>
        </tr>)}</tbody>
      </table>
    </div>
    <AboutNumbers><p>{players
      ? "Active players are distinct current roster members with measured use in the selected period. Team participation shows tracking coverage."
      : "Each workout start uses its start date and each completion uses its end date in the selected period. Workouts are grouped by the player's current team."}</p></AboutNumbers>
  </section>;
}
