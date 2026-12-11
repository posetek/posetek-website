import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { scheduleMonday } from "../../lib/organization-leader-dates";
import {
  calendarWeek, categoryOf, chipWords, doseText, isPlanned, kindLabel, longDay, monthOfWeek, monthTitle, monthWeeks, playerShare, plural,
  sessionDate, sessionMeta, sessionName, sessionTitle, shortMonth, shownTeam, stepPeriod, timeRange, weekTitle,
  type CalendarDay, type CalendarLayout, type CalendarWeek,
} from "./leaderCalendarModel";
import { checkLeaderSchedule, type LeaderSchedule, type LeaderScheduleEvent } from "./leaderSchedule";
import type { Team } from "./leaderReport";
import { cacheFor, readKey, type CachedRead } from "./scheduleCache";
import { useCalendarLayout } from "./useCalendarLayout";
import "./leader-calendar.scss";

type Loader = (weekStart: string, teamId: string | null) => Promise<LeaderSchedule>;
export type WeekView = { status: CachedRead<LeaderSchedule>["status"]; week: CalendarWeek };
type OpenSession = (event: LeaderScheduleEvent, week: CalendarWeek, opener: HTMLElement) => void;
type OpenDay = (day: CalendarDay, week: CalendarWeek, opener: HTMLElement) => void;

const MAX_CHIPS = 3;
const weekdays = [["Mon", "Monday"], ["Tue", "Tuesday"], ["Wed", "Wednesday"], ["Thu", "Thursday"], ["Fri", "Friday"],
  ["Sat", "Saturday"], ["Sun", "Sunday"]] as const;

function Glyph({ path, size = 20 }: { path: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={path}/></svg>;
}

function SessionChip({ event, week, tall = false, onOpen }: { event: LeaderScheduleEvent; week: CalendarWeek; tall?: boolean; onOpen: OpenSession }) {
  const game = event.kind === "game";
  const line = chipWords(event, tall).map((word, index) =>
    <Fragment key={index}>{index > 0 && " "}{game && index === 0 ? <b>{word}</b> : word}</Fragment>);
  return <button type="button" className="leader-calendar-chip" data-category={categoryOf(event)} data-kind={event.kind}
    data-planned={isPlanned(event) || undefined} data-size={tall ? "tall" : undefined} aria-label={sessionName(event, week.weekStart, tall)}
    onClick={click => onOpen(event, week, click.currentTarget)}>
    {tall ? <><span className="leader-calendar-chip-title">{line}</span><span className="leader-calendar-chip-meta">{sessionMeta(event)}</span></> : line}
  </button>;
}

function Failed({ onRetry }: { onRetry(): void }) {
  return <span className="leader-calendar-failed">Couldn’t load · <button type="button" onClick={onRetry}>Retry</button></span>;
}

function DayDate({ date, today }: { date: string; today: string }) {
  const day = Number(date.slice(8));
  return <time className="leader-calendar-date" dateTime={date}>
    <span aria-hidden="true">{day === 1 ? shortMonth(date) + " 1" : day}</span>
    <span className="leader-sr">{(date === today ? "Today, " : "") + longDay(date)}</span>
  </time>;
}

export function CalendarMonth({ month, weeks, today, caption, onOpen, onDay, onRetry }: {
  month: string; weeks: WeekView[]; today: string; caption: string; onOpen: OpenSession; onDay: OpenDay; onRetry(weekStart: string): void;
}) {
  return <table className="leader-calendar-grid">
    <caption className="leader-sr">{caption}</caption>
    <thead><tr>{weekdays.map(([short, long]) => <th scope="col" key={short}><abbr title={long}>{short}</abbr></th>)}</tr></thead>
    {weeks.map(({ status, week }) => <tbody key={week.weekStart} data-status={status}>
      <tr>{week.days.map((day, index) => {
        const shown = day.sessions.slice(0, MAX_CHIPS);
        const more = day.sessions.length - shown.length;
        return <td key={day.date} data-outside={!day.date.startsWith(month) || undefined} data-today={day.date === today || undefined}>
          <DayDate date={day.date} today={today}/>
          {status === "loading" ? index % 2 === 1 && <span className="leader-calendar-skeleton" aria-hidden="true"/>
            : shown.length > 0 && <ul className="leader-calendar-chips">{shown.map((event, item) =>
              <li key={item}><SessionChip event={event} week={week} onOpen={onOpen}/></li>)}</ul>}
          {more > 0 && <button type="button" className="leader-calendar-more" aria-label={"+" + more + " more on " + longDay(day.date)}
            onClick={click => onDay(day, week, click.currentTarget)}>+{more} more</button>}
        </td>;
      })}</tr>
      {status === "error" ? <tr className="leader-calendar-strip"><td colSpan={7}><Failed onRetry={() => onRetry(week.weekStart)}/></td></tr>
        : week.anyDay.length > 0 && <tr className="leader-calendar-strip"><td colSpan={7}><div>
          <span className="leader-calendar-strip-label">Any day</span>
          <ul>{week.anyDay.map((event, item) => <li key={item}><SessionChip event={event} week={week} onOpen={onOpen}/></li>)}</ul>
        </div></td></tr>}
    </tbody>)}
  </table>;
}

export function CalendarWeekList({ view: { status, week }, today, onOpen, onRetry }: {
  view: WeekView; today: string; onOpen: OpenSession; onRetry(weekStart: string): void;
}) {
  const anyDay = useId();
  return <div className="leader-calendar-week" data-status={status}>
    {status === "error" && <p className="leader-calendar-message"><Failed onRetry={() => onRetry(week.weekStart)}/></p>}
    <ol>{week.days.map((day, index) => <li key={day.date} data-today={day.date === today || undefined}>
      <time className="leader-calendar-weekday" dateTime={day.date}>
        <span aria-hidden="true">{weekdays[index][0]}</span><strong aria-hidden="true">{Number(day.date.slice(8))}</strong>
        <span className="leader-sr">{(day.date === today ? "Today, " : "") + longDay(day.date)}</span>
      </time>
      {status === "loading" ? <span className="leader-calendar-skeleton" aria-hidden="true"/>
        : day.sessions.length ? <ul className="leader-calendar-stack">{day.sessions.map((event, item) =>
          <li key={item}><SessionChip event={event} week={week} tall onOpen={onOpen}/></li>)}</ul>
          : status === "ready" && <span className="leader-calendar-none"><span aria-hidden="true">–</span><span className="leader-sr">Nothing scheduled</span></span>}
    </li>)}</ol>
    {week.anyDay.length > 0 && <section className="leader-calendar-anyday" aria-labelledby={anyDay}>
      <h3 id={anyDay}>Any day this week</h3>
      <ul className="leader-calendar-stack">{week.anyDay.map((event, item) =>
        <li key={item}><SessionChip event={event} week={week} tall onOpen={onOpen}/></li>)}</ul>
    </section>}
  </div>;
}

/** What one session is, as far as the schedule knows it. */
export function SessionDetails({ event, week, titleId }: { event: LeaderScheduleEvent; week: CalendarWeek; titleId?: string }) {
  const team = categoryOf(event) === "team";
  const time = timeRange(event);
  const field = [event.field, event.shared ? "Shared field" : null].filter(Boolean).join(" · ");
  const workouts = event.workouts ?? [];
  const several = workouts.length > 1;
  return <div className="leader-calendar-details">
    <p className="leader-calendar-tag" data-category={categoryOf(event)}><span>{team ? "Team" : "PoseTek"}</span>{kindLabel(event)}</p>
    <h2 id={titleId}>{sessionTitle(event)}</h2>
    <dl className="leader-calendar-facts">
      <div><dt>Date</dt><dd>{sessionDate(event, week.weekStart)}</dd></div>
      {(time || team) && <div><dt>Time</dt><dd>{time ?? "Not set"}</dd></div>}
      {field && <div><dt>Field</dt><dd>{field}</dd></div>}
      {event.playerCount !== null && <div><dt>Players</dt><dd>{playerShare(event)} assigned</dd></div>}
    </dl>
    {isPlanned(event) && <p className="leader-calendar-note">Planned. Not sent to players yet.</p>}
    {event.source === "reviewedPlan" && <p className="leader-calendar-note">From the club practice plan.</p>}
    {!team && !workouts.length && <p className="leader-calendar-note">Workout details aren’t available yet.</p>}
    {workouts.map((workout, index) => {
      const players = several && workout.playerCount !== null ? plural(workout.playerCount, "player") : null;
      // A lone workout's title is the heading; with nothing more to say it adds no section.
      if (!several && !workout.minutes && !workout.intent && !workout.blocks.length) return null;
      return <section className="leader-calendar-workout" key={index}>
        {players && <h3>{players}</h3>}
        {several && <p className="leader-calendar-workout-title">{workout.title}</p>}
        {workout.minutes ? <p className="leader-calendar-workout-meta">{workout.minutes} min</p> : null}
        {workout.intent && <p>{workout.intent}</p>}
        {workout.blocks.length > 0 && <ol>{workout.blocks.map((block, item) => {
          const dose = doseText(block);
          return <li key={item}><strong>{block.name}</strong>{dose && <span>{dose}</span>}</li>;
        })}</ol>}
      </section>;
    })}
    {event.kind === "practice" && week.notes.length > 0 && <section className="leader-calendar-workout">
      <h3>Practice notes</h3>
      <ul>{week.notes.map(note => <li key={note}>{note}</li>)}</ul>
    </section>}
  </div>;
}

function CalendarDialog({ opener, onClose, children }: { opener: HTMLElement; onClose(): void; children(titleId: string): ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Native modality contains focus and makes the page inert; closing returns focus to the chip.
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
      if (opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);
  return <dialog ref={dialog} className="leader-calendar-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="leader-calendar-dialog-panel">
      <button type="button" className="leader-calendar-close" aria-label="Close" onClick={onClose}><Glyph path="m6 6 12 12M18 6 6 18"/></button>
      {children(titleId)}
    </div>
  </dialog>;
}

/** Everything the calendar shows; the container derives it from the address and the reads. */
export type CalendarState = {
  layout: CalendarLayout;
  weekStart: string;
  today: string;
  teams: Team[];
  teamId: string | null;
  teamName: string | null;
  weeks: WeekView[];
  status: "ready" | "denied" | "noTeams" | "teamsFailed";
};

export function CalendarView({ state, onTeam, onWeekChange, onRetry, header }: {
  state: CalendarState;
  onTeam(id: string): void;
  onWeekChange(week: string): void;
  /** One week, or every failed read when null. */
  onRetry(weekStart: string | null): void;
  header?: ReactNode;
}) {
  const { layout, weekStart, today, teams, teamId, teamName, weeks, status } = state;
  const [openDay, setOpenDay] = useState<{ day: CalendarDay; week: CalendarWeek; opener: HTMLElement } | null>(null);
  const [openSession, setOpenSession] = useState<{ event: LeaderScheduleEvent; week: CalendarWeek; opener: HTMLElement } | null>(null);
  const month = monthOfWeek(weekStart);
  const unit = layout === "month" ? "month" : "week";
  const title = layout === "month" ? monthTitle(month) : weekTitle(weekStart);
  const previous = stepPeriod(weekStart, layout, -1);
  const next = stepPeriod(weekStart, layout, 1);
  const currentWeek = scheduleMonday(today) ?? weekStart;
  const empty = weeks.every(({ status, week }) => status === "ready" && !week.anyDay.length && week.days.every(day => !day.sessions.length));
  // Without a team calendar for some of these dates, "nothing scheduled" would not be true.
  const noCalendar = weeks.some(({ week }) => week.calendarStatus === "notSet");
  const openFrom: OpenSession = (event, week, opener) => setOpenSession({ event, week, opener });

  return <div className="leader-calendar" data-layout={layout}>
    {header}
    {status === "denied" ? <div className="leader-panel leader-status" role="alert"><p>Access to this schedule is unavailable.</p>
      <button type="button" className="leader-button" onClick={() => onRetry(null)}>Try again</button></div>
      : status === "noTeams" ? <p className="leader-calendar-message">No teams yet.</p> : <>
        <div className="leader-calendar-toolbar">
          <label className="leader-calendar-team"><span className="leader-sr">Team</span>
            <select value={teamId ?? ""} disabled={!teamId} onChange={event => onTeam(event.target.value)}>
              {!teamId && <option value="">Loading…</option>}
              {teamId && !teams.some(team => team.id === teamId) && <option value={teamId}>{teamName ?? "Selected team"}</option>}
              {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <div className="leader-calendar-period">
            <button type="button" className="leader-calendar-step" aria-label={"Previous " + unit} disabled={!previous}
              onClick={() => previous && onWeekChange(previous)}><Glyph path="m15 6-6 6 6 6"/></button>
            <h2 aria-live="polite">{title}</h2>
            <button type="button" className="leader-calendar-step" aria-label={"Next " + unit} disabled={!next}
              onClick={() => next && onWeekChange(next)}><Glyph path="m9 6 6 6-6 6"/></button>
            <button type="button" className="leader-calendar-today" onClick={() => onWeekChange(currentWeek)}>Today</button>
          </div>
          <ul className="leader-calendar-legend" aria-label="Legend">
            <li data-category="team">Team</li>
            <li data-category="posetek">PoseTek</li>
          </ul>
        </div>
        {status === "teamsFailed" ? <p className="leader-calendar-message"><Failed onRetry={() => onRetry(null)}/></p> : <>
          {empty && <p className="leader-calendar-message" role="status">{noCalendar ? "No team calendar" : "Nothing scheduled"} this {unit}.</p>}
          {layout === "month"
            ? <CalendarMonth month={month} weeks={weeks} today={today} caption={[title, teamName].filter(Boolean).join(" · ")}
              onOpen={openFrom} onDay={(day, week, opener) => setOpenDay({ day, week, opener })} onRetry={onRetry}/>
            : <CalendarWeekList view={weeks[0]} today={today} onOpen={openFrom} onRetry={onRetry}/>}
        </>}
      </>}
    {openDay && <CalendarDialog opener={openDay.opener} onClose={() => setOpenDay(null)}>{titleId => <>
      <h2 id={titleId}>{longDay(openDay.day.date)}</h2>
      <ul className="leader-calendar-stack">{openDay.day.sessions.map((event, item) =>
        <li key={item}><SessionChip event={event} week={openDay.week} tall onOpen={openFrom}/></li>)}</ul>
    </>}</CalendarDialog>}
    {openSession && <CalendarDialog opener={openSession.opener} onClose={() => setOpenSession(null)}>
      {titleId => <SessionDetails event={openSession.event} week={openSession.week} titleId={titleId}/>}
    </CalendarDialog>}
  </div>;
}

type CalendarProps = {
  organizationId: string;
  /** The team named in the address; the first team is shown when it is missing or not the organization's. */
  teamId: string | null;
  /** Teams already read by Overview; when empty the calendar reads the list once. */
  teams: Team[];
  /** `replace` corrects the address without adding a Back step. */
  onTeam(id: string, replace?: boolean): void;
  /** Monday of the week in the address; the month shown is the month of its Thursday. */
  weekStart: string;
  onWeekChange(week: string): void;
  today: string;
  loadWeek: Loader;
  /** Tests and previews can fix the layout; otherwise it follows the 720px breakpoint. */
  layout?: CalendarLayout;
  /** Rendered above the toolbar with the team currently shown. */
  renderHeader?: (teamId: string | null) => ReactNode;
};

/** One team's month (desktop) or week (phone), composed from the one-week schedule read. */
export default function LeaderTeamCalendar({ organizationId, teamId, teams, onTeam, weekStart, onWeekChange, today, loadWeek,
  layout: forcedLayout, renderHeader }: CalendarProps) {
  const layout = useCalendarLayout(forcedLayout);
  const cache = cacheFor<LeaderSchedule>(loadWeek);
  // Every settled read redraws every calendar on this loader, including one mounted after the read began.
  useSyncExternalStore(cache.subscribe, cache.version, cache.version);
  // A retry, or the tab coming back into view, checks every week shown again.
  const [pass, setPass] = useState(0);
  useEffect(() => {
    const visible = () => { if (document.visibilityState === "visible") setPass(value => value + 1); };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, []);

  const currentWeek = scheduleMonday(today) ?? weekStart;
  const weeks = layout === "month" ? monthWeeks(monthOfWeek(weekStart)) : [weekStart];
  const list = teams.length ? undefined : cache.read(readKey(organizationId, null, currentWeek));
  // The organization's teams, once known.
  const known = teams.length ? teams : list?.status === "ready" ? list.data.teams.map(({ id, name }) => ({ id, name })) : null;
  const selected = shownTeam(teamId, known);
  const visible = weeks.join(",");

  // A team that is not the organization's gives way to the first team, without adding a Back step.
  useEffect(() => { if (teamId && selected && selected !== teamId) onTeam(selected, true); }, [teamId, selected, onTeam]);

  useEffect(() => {
    // Each read settles under its own key, so a late answer for another team or week is never shown here.
    const need = (week: string, team: string | null, maxAge?: number) => cache.need(readKey(organizationId, team, week),
      () => loadWeek(week, team).then(raw => checkLeaderSchedule(raw, { organizationId, weekStart: week, teamId: team })), maxAge);
    // Without Overview's team list, read it once; a team named in the address does not wait for it.
    if (!teams.length) need(currentWeek, null, Infinity);
    if (selected) for (const week of visible.split(",")) need(week, selected);
  }, [cache, loadWeek, organizationId, teams.length, currentWeek, selected, visible, pass]);

  const reads = weeks.map(week => selected ? cache.read(readKey(organizationId, selected, week)) : undefined);
  // A refused team is the organization's only once the list says so; until then it waits for the list.
  const refused = reads.some(read => read?.status === "error" && read.denied);
  const views: WeekView[] = weeks.map((week, index) => {
    const read = reads[index];
    return { status: !read || (read.status === "error" && read.denied) ? "loading" : read.status,
      week: calendarWeek(week, read?.status === "ready" ? read.data.teams.find(team => team.id === selected) : null) };
  });
  const loadedName = reads.flatMap(read => read?.status === "ready" ? read.data.teams : [])[0]?.name;
  const teamName = known?.find(team => team.id === selected)?.name ?? loadedName ?? null;
  const status = (list?.status === "error" && list.denied) || (known && refused) ? "denied"
    : known && !known.length ? "noTeams"
    : list?.status === "error" && (!selected || refused) ? "teamsFailed" : "ready";

  return <CalendarView state={{ layout, weekStart, today, teams: known ?? [], teamId: selected, teamName, weeks: views, status }}
    onTeam={onTeam} onWeekChange={onWeekChange} onRetry={() => setPass(value => value + 1)} header={renderHeader?.(selected)}/>;
}
