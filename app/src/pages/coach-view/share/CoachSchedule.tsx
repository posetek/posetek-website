import { useState } from "react";
import type { ScheduleEvent, ScheduleSession } from "./scheduleModel";
import type { SharedTeam } from "./reportData";
import { CalendarView, type WeekView } from "../../organization-leader/CalendarView";
import { calendarWeek, weekTitle } from "../../organization-leader/leaderCalendarModel";
import { coachWeekView, type CoachEvent, type CoachWeek, type Group, type ReviewPlan } from "./coachCalendarModel";
import { useCoachPeriod, type CoachPeriod } from "./useCoachPeriod";
import "./coach-schedule.css";

export type ScheduleSnapshot = {
  asOf: string;
  timezone: string;
  weeks: (ReviewPlan & {
    weekStart: string;
    events: ScheduleEvent[];
    players: ({ playerName: string; sessions: ScheduleSession[] } | null)[];
  })[];
};
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const asDate = (date: string) => new Date(date + "T12:00:00Z");

const stateLabels = { done: "Done", endedEarly: "Ended early", missed: "Missed", carried: "Carried over", due: "Due", upcoming: "Upcoming", unconfirmed: "Completion unconfirmed" };

function WorkStatus({ session }: { session: ScheduleSession }) {
  return <div>{session.minutes != null && <span>{session.minutes} min</span>}
      <span className="cr-schedule-status" data-state={session.status}>{stateLabels[session.status]}</span>
      {session.status === "carried" && session.assignedDate && <span>From {monthDay.format(asDate(session.assignedDate))}</span>}
    </div>;
}

function AssignmentDetails({ group }: { group: Group }) {
  const done = group.members.filter(member => member.work.every(session => session.status === "done")).length;
  const partial = group.members.filter(member => member.work.some(session => session.status === "endedEarly")).length;
  const unconfirmed = group.members.filter(member => member.work.some(session => session.status === "unconfirmed")).length;
  return <section className="cr-schedule-assignment">
    <h3>{done} of {group.members.length} done{partial > 0 && ` · ${partial} ended early`}{unconfirmed > 0 && ` · ${unconfirmed} unconfirmed`}</h3>
    <ul>{group.members.map(member => <li key={member.id} className="cr-schedule-work">
      <strong>{member.name}</strong>
      {member.work.map(session => <WorkStatus key={session.id} session={session}/>)}
    </li>)}</ul>
  </section>;
}

export function CoachCalendar({ period, players, today, timezone, weeks, loading, calendarMessage, teamMessage }: {
  period: CoachPeriod; players: readonly { id: string; name: string }[]; today: string;
  timezone: string; weeks: CoachWeek[]; loading?: boolean; calendarMessage?: string; teamMessage?: string;
}) {
  const [selected, select] = useState("");
  const playerId = players.find(player => player.id === selected)?.id ?? "";
  const { layout, weekStart, bounds } = period;
  const notices = new Map<string, { name: string; messages: Set<string> }>();
  const views: WeekView[] = period.weeks.map(start => {
    const data = weeks.find(week => week.weekStart === start);
    if (!data) return { week: calendarWeek(start, null), status: loading ? "loading" : "unpublished" };
    for (const row of data.players) {
      if (!row.message || (playerId && playerId !== row.id)) continue;
      const notice = notices.get(row.id) ?? { name: row.name, messages: new Set<string>() };
      notice.messages.add(row.message);
      notices.set(row.id, notice);
    }
    return coachWeekView(data, playerId, timezone, calendarMessage || teamMessage ? "partial" : "ready");
  });
  const proposed = !playerId && weeks.some(week => week.proposals?.length || week.notes?.length);
  const notes = new Map<string, string[]>();
  if (proposed) for (const week of weeks) {
    for (const note of new Set(week.notes ?? [])) {
      if (note.trim()) notes.set(note, [...(notes.get(note) ?? []), weekTitle(week.weekStart)]);
    }
  }
  const missing = views.some(view => view.status === "unpublished");
  const picker = players.length ? <label className="leader-calendar-team"><span className="leader-sr">Player</span>
    <select value={playerId} onChange={event => select(event.currentTarget.value)}>
      <option value="">All players</option>
      {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
    </select>
  </label> : null;
  return <section className="cr-schedule" aria-label="Team calendar and PoseTek sessions">
    <CalendarView state={{ layout, weekStart, today, teams: [], teamId: null, teamName: null, weeks: views, status: "ready" }}
      onWeekChange={period.select} onRetry={() => {}} weekBounds={bounds} picker={picker}
      sessionContent={(event: CoachEvent) => event.group && <AssignmentDetails group={event.group}/>}
      header={<>
        {timezone && <p className="cr-schedule-zone">{bounds && `As of ${dateFormat.format(asDate(today))} · `}{timezone.replaceAll("_", " ")}</p>}
        {proposed && <aside className="cr-schedule-review">
          <strong>Proposed sessions</strong> · For coach review only. These sessions haven’t been assigned to players.
          {[...notes].map(([note, dates]) => <p key={note}>
            {dates.length < weeks.length && <b>{dates.join(", ")} · </b>}{note}
          </p>)}
        </aside>}
        {loading && <p role="status" className="cr-schedule-notice">Loading schedule…</p>}
        {calendarMessage && <p className="cr-schedule-notice" role="status"><b>Team calendar</b> · {calendarMessage}</p>}
        {teamMessage && <p className="cr-schedule-notice" role="status"><b>PoseTek work</b> · {teamMessage}</p>}
        {missing && <p className="cr-schedule-notice" role="status">{layout === "week" ?
          "No schedule was published for this week." : "Shaded weeks are outside this report."}</p>}
        {notices.size > 0 && <details className="cr-schedule-coverage">
          <summary>Schedule updates for {notices.size} {notices.size === 1 ? "player" : "players"}</summary>
          <ul>{[...notices].map(([id, item]) => <li key={id}><b>{item.name}</b> · {[...item.messages].join(" ")}</li>)}</ul>
        </details>}
      </>}/>
  </section>;
}

export function SnapshotSchedule({ team }: { team: SharedTeam }) {
  const schedule = team.schedule;
  if (!schedule?.weeks.length) return <p className="cr-schedule-notice">This report has no published schedule. Open your signed-in coach report to see current assignments.</p>;
  return <PublishedSchedule team={team} schedule={schedule}/>;
}

function PublishedSchedule({ team, schedule }: { team: SharedTeam; schedule: ScheduleSnapshot }) {
  const draftOnly = (week: ScheduleSnapshot["weeks"][number]) =>
    !week.players.length && (week.proposals !== undefined || week.notes !== undefined);
  const players = schedule.weeks.every(draftOnly) ? [] : team.athletes.map((athlete, i) => ({ id: String(i), name: athlete.name }));
  const dates = schedule.weeks.map(week => week.weekStart).sort();
  const period = useCoachPeriod(schedule.asOf, { first: dates[0], last: dates[dates.length - 1] });
  const weeks = schedule.weeks.filter(week => period.weeks.includes(week.weekStart)).map(week => ({
    weekStart: week.weekStart, events: week.events, proposals: week.proposals, notes: week.notes,
    players: draftOnly(week) ? [] : players.map((player, i) => {
      const published = week.players[i];
      return published?.playerName === player.name
        ? { ...player, sessions: published.sessions }
        : { ...player, sessions: [], message: "No published schedule for this player." };
    }),
  }));
  return <CoachCalendar players={players} today={schedule.asOf} timezone={schedule.timezone} period={period} weeks={weeks}/>;
}
