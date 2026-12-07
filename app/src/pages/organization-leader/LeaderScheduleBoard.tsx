import { useEffect, useId, useRef, useState } from "react";
import { scheduleDays, type LeaderScheduleDay } from "../../lib/organization-leader-path";
import Icon from "../admin/views/AdminWorkspaceIcon";
import { shiftDate } from "../insights/lib/expandedQuery";
import { LeaderReportSections } from "./LeaderSectionMotion";
import { checkLeaderSchedule, firstScheduleDay, lastScheduleDay, scheduleMonday, type LeaderSchedule, type LeaderScheduleEvent, type LeaderScheduleTeam } from "./leaderSchedule";
import type { Team } from "./leaderReport";
import "./leader-schedule.scss";

const dateOf = (date: string) => new Date(date + "T12:00:00Z");
const rangeFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", weekday: "long" });
const kinds = { practice: "Practice", game: "Game", thirdDay: "Third-day training", programTraining: "Program training" } as const;
const eventKinds = Object.keys(kinds) as (keyof typeof kinds)[];
const legendLabels = { practice: ["practice", "practices"], game: ["game", "games"], thirdDay: ["third-day session", "third-day sessions"],
  programTraining: ["program session", "program sessions"] } as const;
const statusLabel = { available: "Available", notSet: "Not set", partial: "Partially available", planned: "Planned · delivery unconfirmed" } as const;
const zoneLabel = (zone: string) => zone.includes("/") ? zone.split("/").at(-1)!.replaceAll("_", " ") + " time" : zone;
function clock(value: string) {
  const [h, m] = value.split(":");
  return (Number(h) % 12 || 12) + ":" + m + (Number(h) < 12 ? " AM" : " PM");
}

function coachLine(team: LeaderScheduleTeam) {
  const label = team.name.toLocaleLowerCase("en-US");
  return team.coaches.filter(name => !label.includes(name.toLocaleLowerCase("en-US"))).join(" · ");
}

function eventLabel(event: LeaderScheduleEvent) {
  if (event.source === "programPlan") return "Planned third-day training";
  if (event.kind === "programTraining" && event.trainingType === "homework") return "Program homework";
  return kinds[event.kind];
}

type Entry = { event: LeaderScheduleEvent; team: LeaderScheduleTeam };
function DayAgenda({ title, entries, mixedZones }: { title: string; entries: Entry[]; mixedZones: boolean }) {
  return <section className="leader-schedule-day"><h3>{title}</h3>
    <ul>{entries.map(({ event, team }, index) => <li key={index} data-kind={event.kind}>
      <div className="leader-schedule-event">
        <div className="leader-schedule-event-labels">
          <span className="leader-schedule-kind">{eventLabel(event)}</span>
          {event.source === "reviewedPlan" && <span className="leader-schedule-estimate">Planning estimate</span>}
        </div>
        <strong>{team.name}</strong>
        {coachLine(team) && <small>{coachLine(team)}</small>}
        {event.label && event.label.toLowerCase() !== kinds[event.kind].toLowerCase()
          && !(event.kind === "practice" && /^(team )?(practice|training)$/i.test(event.label.trim())) && <span>{event.label}</span>}
      </div>
      <div className="leader-schedule-time">
        {event.startTime && <strong>{clock(event.startTime)}{event.endTime && " – " + clock(event.endTime)}</strong>}
        {!event.startTime && (event.kind === "practice" || event.kind === "game") && <span>Time not set</span>}
        {event.timing === "windowOpen" && <span>Window opens · flexible this week</span>}
        {event.source === "programPlan" && <span>Player assignments unconfirmed</span>}
        {event.playerCount !== null && <span>{event.playerCount} {event.playerCount === 1 ? "player" : "players"} assigned</span>}
        {(event.field || event.shared) && <small>{event.field}{event.field && event.shared && " · "}{event.shared && "Shared field"}{event.field && event.fieldSource === "reviewedPlan" && event.source !== "reviewedPlan" && " · From practice plan"}</small>}
        {mixedZones && <small>{zoneLabel(event.timezone)}</small>}
      </div>
    </li>)}</ul></section>;
}

type DaySelection = { day: LeaderScheduleDay | null; onDayChange(day: LeaderScheduleDay | null): void };

export function ScheduleWeek({ schedule, today, day: dayFilter, onDayChange }: {
  schedule: LeaderSchedule;
  today: string;
} & DaySelection) {
  const id = useId();
  const days = scheduleDays.map((weekday, index) => ({ weekday, date: shiftDate(schedule.weekStart, index) }));
  const byDate = new Map<string | null, Entry[]>();
  const zones = new Set<string>();
  let plannedThirdDays = 0;
  const counts = { practice: 0, game: 0, thirdDay: 0, programTraining: 0 };
  for (const team of schedule.teams) for (const event of team.events) {
    const entries = byDate.get(event.date);
    if (entries) entries.push({ event, team }); else byDate.set(event.date, [{ event, team }]);
    zones.add(event.timezone);
    counts[event.kind]++;
    if (event.source === "programPlan") plannedThirdDays++;
  }
  for (const entries of byDate.values()) entries.sort((a, b) => (a.event.startTime ?? "24:00").localeCompare(b.event.startTime ?? "24:00")
    || a.team.name.localeCompare(b.team.name) || a.event.kind.localeCompare(b.event.kind));
  const activeDays = days.filter(day => (!dayFilter || dayFilter === day.weekday) && byDate.has(day.date));
  const flexible = byDate.get(null) ?? [];
  const notes = new Map<string, string[]>();
  const teamsWithNotes = schedule.teams.filter(team => team.practiceNotes?.length).length;
  for (const team of schedule.teams) {
    for (const note of new Set(team.practiceNotes ?? [])) {
      const names = notes.get(note);
      if (names) names.push(team.name); else notes.set(note, [team.name]);
    }
  }
  const thirdDayNotSet = schedule.teams.filter(team => team.trainingStatus === "notSet").length;
  const incomplete = schedule.teams.filter(team => team.calendarStatus !== "available" || team.trainingStatus === "notSet" || team.trainingStatus === "partial").length;

  return <LeaderReportSections><section className="leader-panel leader-schedule-week" aria-label="Weekly schedule">
    <header className="leader-schedule-header">
      <div><h2>{rangeFormat.formatRange(dateOf(days[0].date), dateOf(days[6].date))}</h2>
        {zones.size > 0 && <p>{zones.size === 1 ? zoneLabel([...zones][0]) : "Dates and times are local to each team."}</p>}
      </div>
      {byDate.size > 0 && <ul className="leader-schedule-legend" aria-label="Sessions in this week">
        {eventKinds.filter(kind => counts[kind] > 0).map(kind =>
          <li key={kind} data-kind={kind}><strong>{counts[kind]}</strong> {legendLabels[kind][counts[kind] === 1 ? 0 : 1]}
            {kind === "thirdDay" && plannedThirdDays > 0 && <span>({plannedThirdDays} planned)</span>}</li>)}
      </ul>}
    </header>
    {thirdDayNotSet > 0 && <p className="leader-schedule-source-note">{thirdDayNotSet === schedule.teams.length
      ? "Third-day training has not been designated for " + (thirdDayNotSet === 1 ? "this team" : "these teams")
      : "Third-day training has not been designated for " + thirdDayNotSet + (thirdDayNotSet === 1 ? " team" : " teams")} this week.</p>}
    {notes.size > 0 && <details className="leader-schedule-notes" open={teamsWithNotes <= 2}>
      <summary>Practice notes <small>{teamsWithNotes} {teamsWithNotes === 1 ? "team" : "teams"}</small></summary>
      <ul>{[...notes].map(([note, names]) => <li key={note}>{note} {names.length === schedule.teams.length && names.length > 1
        ? <small>All teams</small>
        : names.length > 3 ? <details className="leader-schedule-note-teams"><summary>{names.length} teams</summary>
          <ul>{names.map((name, index) => <li key={index}>{name}</li>)}</ul></details>
          : <small>{names.join(" · ")}</small>}</li>)}</ul></details>}
    <div className="leader-schedule-strip" role="group" aria-label="Filter schedule by day">
      {days.map(({ date, weekday }) => {
        const entries = byDate.get(date) ?? [];
        const label = (date === today ? "Today, " : "") + dayFormat.format(dateOf(date)) + ", " + entries.length + (entries.length === 1 ? " session" : " sessions");
        return <button key={date} type="button" aria-controls={id} aria-current={date === today ? "date" : undefined} aria-pressed={dayFilter === weekday} aria-label={label}
          onClick={() => onDayChange(dayFilter === weekday ? null : weekday)}>
          <span>{weekday[0].toUpperCase() + weekday.slice(1)}</span><strong>{Number(date.slice(-2))}</strong>
          <span className="leader-schedule-dots" aria-hidden="true">
            {eventKinds.filter(kind => entries.some(entry => entry.event.kind === kind))
              .map(kind => <i key={kind} data-kind={kind}/>)}
          </span>
        </button>;
      })}
    </div>
    <div className="leader-schedule-agenda" id={id}>
      {dayFilter && <button type="button" className="leader-team-link" onClick={() => onDayChange(null)}>Show full week</button>}
      {activeDays.map(day => <DayAgenda key={day.date} title={dayFormat.format(dateOf(day.date))}
        entries={byDate.get(day.date)!} mixedZones={zones.size > 1}/>)}
      {!activeDays.length && (dayFilter || !flexible.length) && <p className="leader-schedule-empty" role="status">{dayFilter
        ? "No published sessions for this day." : "No published sessions for this week."}</p>}
      {flexible.length > 0 && <DayAgenda title="Any day this week" entries={flexible} mixedZones={zones.size > 1}/>}
    </div>
  </section>
    {schedule.teams.length > 0 && <details className="leader-panel leader-schedule-coverage">
      <summary>Schedule coverage <span>{schedule.teams.length} {schedule.teams.length === 1 ? "team" : "teams"}{incomplete > 0 && " · " + incomplete + " with gaps"}</span></summary>
      <table className="leader-table"><caption className="leader-sr">Schedule sources by team</caption>
        <thead><tr><th scope="col">Team</th><th scope="col">Team calendar</th><th scope="col">Third-day training</th></tr></thead>
        <tbody>{schedule.teams.map(team => <tr key={team.id}><th scope="row">{team.name}<small>{coachLine(team) ||
            (!team.coaches.length && !/\bcoach\s+\S/i.test(team.name) && "Coach assignment unavailable")}</small></th>
          <td data-label="Team calendar">{statusLabel[team.calendarStatus]}</td><td data-label="Third-day training">{statusLabel[team.trainingStatus]}</td></tr>)}</tbody>
      </table>
    </details>}
  </LeaderReportSections>;
}

type BoardProps = DaySelection & {
  weekStart: string;
  onWeekChange(week: string): void;
  organizationId: string;
  teamId: string | null;
  teams: Team[];
  onTeam(id: string | null): void;
  today: string;
  loadWeek(weekStart: string, teamId: string | null): Promise<LeaderSchedule>;
};
type WeekRead = { key: string; data?: LeaderSchedule; error?: string };

export default function LeaderScheduleBoard({ organizationId, teamId, teams, onTeam, today, loadWeek, weekStart, onWeekChange, day, onDayChange }: BoardProps) {
  const currentWeek = scheduleMonday(today)!;
  const jumpInput = useRef<HTMLInputElement>(null);
  const previousWeek = scheduleMonday(shiftDate(weekStart, -7));
  const nextWeek = scheduleMonday(shiftDate(weekStart, 7));
  function browse(week: string | null) {
    if (!week) return;
    if (jumpInput.current) jumpInput.current.value = week;
    onWeekChange(week);
  }
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<WeekRead | null>(null);
  const [directory, setDirectory] = useState<Team[]>([]);
  const key = JSON.stringify([organizationId, teamId, weekStart, attempt]);
  useEffect(() => {
    let current = true;
    void loadWeek(weekStart, teamId).then(raw => {
      if (!current) return;
      const data = checkLeaderSchedule(raw, { organizationId, weekStart, teamId });
      if (teamId === null) setDirectory(data.teams.map(({ id, name }) => ({ id, name })));
      setRead({ key, data });
    }).catch((error: unknown) => {
      if (!current) return;
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      const denied = /permission-denied|unauthenticated/.test(code);
      if (denied) setDirectory([]);
      setRead({ key, error: denied ? "Access to this schedule is unavailable." : "This week’s schedule could not be loaded." });
    });
    return () => { current = false; };
  }, [loadWeek, organizationId, teamId, weekStart, key]);
  const result = read?.key === key ? read : null;
  const options = directory.length ? directory : teams;
  const selectedName = result?.data?.teams.find(team => team.id === teamId)?.name;
  return <div className="leader-schedule">
    <section className="leader-filters" aria-label="Schedule filters">
      <label>Team<select aria-label="Team" value={teamId ?? ""} onChange={event => onTeam(event.target.value || null)}>
        <option value="">All teams</option>
        {teamId && !options.some(team => team.id === teamId) && <option value={teamId}>{selectedName ?? "Selected team"}</option>}
        {options.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
      </select></label>
      <form className="leader-week-jump" onSubmit={event => {
        event.preventDefault();
        const day = scheduleMonday(jumpInput.current?.value ?? "");
        if (day) browse(day);
      }}>
        <label>Jump to week<input type="date" min={firstScheduleDay} max={lastScheduleDay} required
          ref={jumpInput} key={weekStart} defaultValue={weekStart}/></label>
        <button type="submit" className="leader-button" aria-label="Go to week">Go</button>
      </form>
      <div role="group" aria-label="Browse schedule weeks" className="leader-week-controls">
        <button type="button" className="leader-button" disabled={!previousWeek} onClick={() => browse(previousWeek)} aria-label="Previous week"><Icon name="arrow_back"/>Previous week</button>
        <button type="button" className="leader-button" disabled={weekStart === currentWeek} onClick={() => browse(currentWeek)}>This week</button>
        <button type="button" className="leader-button" disabled={!nextWeek} onClick={() => browse(nextWeek)} aria-label="Next week">Next week<Icon name="arrow_forward"/></button>
      </div>
    </section>
    {result?.data ? <ScheduleWeek key={key} schedule={result.data} today={today} day={day} onDayChange={onDayChange}/>
      : result?.error ? <div className="leader-panel leader-status" role="alert">{result.error}
        <button className="leader-button" type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
        : <p role="status" className="leader-panel">Loading the weekly schedule…</p>}
  </div>;
}
