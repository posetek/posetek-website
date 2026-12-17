import { useState } from "react";
import { formatDay, reportDates, reportWeek, validReportDates } from "./leaderReport";
import type { Dates, Team } from "./leaderReport";

export type Selection = { kind: "allTime" } | (Dates & { kind: "range" | "week" });
const periods = [{ days: 7, label: "Last 7 days" }, { days: 30, label: "Last 30 days" }, { days: 90, label: "Last 90 days" }, { days: 365, label: "Last year" }];

export default function LeaderReportFilters({ teams, teamId, onTeam, selection, onSelect, report, today, refresh, loading }: {
  teams: Team[]; teamId: string | null; onTeam(value: string | null): void; selection: Selection;
  onSelect(value: Selection): void; report?: Dates; today: string; refresh(): void; loading: boolean;
}) {
  const allTime = selection.kind === "allTime";
  const dates = allTime ? report : selection;
  const anchor = allTime ? today : selection.endDate;
  const week = reportWeek(anchor, today);
  const thisWeek = reportWeek(today, today);
  const currentWeek = week.startDate === thisWeek.startDate;
  const preset = selection.kind === "range" && periods.find(item =>
    selection.endDate === today && reportDates(item.days, today).startDate === selection.startDate);
  const [draft, setDraft] = useState<Dates | null>(null);
  const [error, setError] = useState("");
  let selected = "custom";
  if (!draft) {
    if (allTime) selected = "allTime";
    else if (selection.kind === "week") selected = currentWeek ? "week" : "selectedWeek";
    else if (preset) selected = String(preset.days);
  }

  function select(value: Selection) {
    setError("");
    setDraft(null);
    onSelect(value);
  }
  function changePeriod(value: string) {
    if (value === "allTime") return select({ kind: "allTime" });
    if (value === "week") return select({ kind: "week", ...thisWeek });
    if (value === "custom") { setError(""); setDraft(allTime ? reportDates(7, today) : selection); return; }
    const period = periods.find(item => item.days === Number(value));
    if (period) select({ kind: "range", ...reportDates(period.days, today) });
  }
  const custom = selected === "custom" ? draft ?? dates : undefined;
  return <section className="leader-filters" aria-label="Report scope">
    <label>Team<select aria-label="Team" value={teamId ?? ""} onChange={event => onTeam(event.target.value || null)}>
      <option value="">All teams</option>{teams.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
    </select></label>
    <label>Period<select aria-label="Period" value={selected} onChange={event => changePeriod(event.target.value)}>
      <option value="allTime">All time</option>
      <option value="week">This week</option>
      {selected === "selectedWeek" && <option value="selectedWeek">Week of {formatDay(week.startDate)}</option>}
      {periods.map(item => <option value={item.days} key={item.days}>{item.label}</option>)}<option value="custom">Custom dates</option>
    </select></label>
    <div className="leader-week-controls" role="group" aria-label="Browse calendar weeks">
      <button type="button" className="leader-button" onClick={() => select({kind: "week", ...reportWeek(anchor, today, -1)})}>Previous week</button>
      <button type="button" className="leader-button" disabled={currentWeek} onClick={() => select({kind: "week", ...reportWeek(anchor, today, 1)})}>Next week</button>
    </div>
    {custom && <form onSubmit={event => {
      event.preventDefault();
      if (!validReportDates(custom, today)) { setError("Choose up to seven days for older dates, or a range within the past year."); return; }
      select({kind: "range", startDate: custom.startDate, endDate: custom.endDate});
    }}>
      <label>From<input type="date" required value={custom.startDate} max={today}
        onChange={event => setDraft({ ...custom, startDate: event.target.value })}/></label>
      <label>Through<input type="date" required value={custom.endDate} min={custom.startDate} max={today}
        onChange={event => setDraft({ ...custom, endDate: event.target.value })}/></label>
      <button type="submit" className="leader-button">Apply dates</button>
    </form>}
    {selection.kind === "week" && !custom && <form key={week.startDate} onSubmit={event => {
      event.preventDefault();
      const day = String(new FormData(event.currentTarget).get("day") ?? "");
      if (validReportDates({startDate: day, endDate: day}, today)) select({kind: "week", ...reportWeek(day, today)});
    }}>
      <label>Week containing<input type="date" name="day" required defaultValue={week.startDate} max={today}/></label>
      <button type="submit" className="leader-button">Go to week</button>
    </form>}
    <p className="leader-dates" aria-live="polite">{dates
      ? formatDay(dates.startDate) + " – " + formatDay(dates.endDate) + " · Pacific time"
      : "All available history · Pacific time"}</p>
    <button type="button" className="leader-button leader-refresh" disabled={loading} onClick={refresh}>Refresh report</button>
    {allTime && <p className="leader-history-note">All time covers the current roster’s available workout history, up to 24 months of player usage and up to one year of coach activity.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
