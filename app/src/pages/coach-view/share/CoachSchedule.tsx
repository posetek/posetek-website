import { useId, useState, type ReactNode } from "react";
import { addDays, mondayOf, type ScheduleEvent, type ScheduleSession } from "./scheduleModel";
import type { SharedTeam } from "./reportData";
import "./coach-schedule.css";

export type ScheduleSnapshot = {
  asOf: string;
  timezone: string;
  weeks: {
    weekStart: string;
    events: ScheduleEvent[];
    players: ({ playerName: string; sessions: ScheduleSession[] } | null)[];
  }[];
};
type Selection = { weekStart: string; playerId: string };
const weekFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const asDate = (date: string) => new Date(date + "T12:00:00Z");

export function ScheduleBrowser({ players, today, firstWeek, lastWeek, timezone, children }: {
  players: readonly { id: string; name: string }[];
  today: string; firstWeek?: string; lastWeek?: string; timezone?: string;
  children: (selection: Selection) => ReactNode;
}) {
  const [selectedPlayer, selectPlayer] = useState("");
  const [selectedWeek, selectWeek] = useState("");
  const playerId = players.find(player => player.id === selectedPlayer)?.id ?? "";
  // UTC is a provisional date for the first calendar request until its timezone arrives.
  const anchor = mondayOf(today) || mondayOf(new Date().toISOString().slice(0, 10));
  const weekStart = selectedWeek || (firstWeek && anchor < firstWeek ? firstWeek : lastWeek && anchor > lastWeek ? lastWeek : anchor);
  return <section className="cr-schedule" aria-label="Weekly schedule">
    <div className="cr-schedule-toolbar">
      <div className="cr-schedule-period">
        <h3 aria-live="polite">{weekFormat.formatRange(asDate(weekStart), asDate(addDays(weekStart, 6)))}</h3>
        {timezone && <small>{timezone.replaceAll("_", " ")}</small>}
      </div>
      <div className="cr-schedule-arrows" aria-label="Change week" role="group">
        <button type="button" aria-label="Previous week" disabled={Boolean(firstWeek && weekStart <= firstWeek)}
          onClick={() => selectWeek(addDays(weekStart, -7))}>←</button>
        <button type="button" aria-label="Next week" disabled={Boolean(lastWeek && weekStart >= lastWeek)}
          onClick={() => selectWeek(addDays(weekStart, 7))}>→</button>
      </div>
      {players.length > 0 && <label className="cr-schedule-player">Player
        <select value={playerId} onChange={e => selectPlayer(e.currentTarget.value)}>
          <option value="">All players</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>}
    </div>
    {children({ weekStart, playerId })}
  </section>;
}

const stateLabels = { done: "Done", endedEarly: "Ended early", missed: "Missed", carried: "Carried over", due: "Due", upcoming: "Upcoming", unconfirmed: "Completion unconfirmed" };

function WorkStatus({ session }: { session: ScheduleSession }) {
  return <div>{session.minutes != null && <span>{session.minutes} min</span>}
      <span className="cr-schedule-status" data-state={session.status}>{stateLabels[session.status]}</span>
      {session.status === "carried" && session.assignedDate && <span>From {monthDay.format(asDate(session.assignedDate))}</span>}
    </div>;
}

export type SchedulePlayerWeek = { id: string; name: string; sessions: readonly ScheduleSession[]; message?: string };
type Group = { title: string; members: { id: string; name: string; work: ScheduleSession[] }[] };

function teamWork(players: readonly SchedulePlayerWeek[], day: string | null): Group[] {
  const groups = new Map<string, Group>();
  for (const player of players) {
    const byTitle = new Map<string, ScheduleSession[]>();
    for (const session of player.sessions) {
      if (session.date !== day) continue;
      const work = byTitle.get(session.title) ?? [];
      work.push(session);
      byTitle.set(session.title, work);
    }
    for (const [title, work] of byTitle) {
      const group = groups.get(title) ?? { title, members: [] };
      group.members.push({ id: player.id, name: player.name, work });
      groups.set(title, group);
    }
  }
  return [...groups.values()];
}

function AssignmentGroup({ group }: { group: Group }) {
  const done = group.members.filter(member => member.work.every(session => session.status === "done")).length;
  const partial = group.members.filter(member => member.work.some(session => session.status === "endedEarly")).length;
  const unconfirmed = group.members.filter(member => member.work.some(session => session.status === "unconfirmed")).length;
  const heading = useId();
  return <li><details className="cr-schedule-assignment">
    <summary><strong id={heading}>{group.title}</strong>
      <small>{done} of {group.members.length} done{partial > 0 && ` · ${partial} ended early`}{unconfirmed > 0 && ` · ${unconfirmed} unconfirmed`}</small>
    </summary>
    <ul aria-labelledby={heading}>{group.members.map(member => <li key={member.id} className="cr-schedule-work">
      <strong>{member.name}</strong>
      {member.work.map(session => <WorkStatus key={session.id} session={session}/>)}
    </li>)}</ul>
  </details></li>;
}

function eventTime(clock: string) {
  const [hour, minute] = clock.split(":");
  return (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) < 12 ? " AM" : " PM");
}

type WeekProps = {
  weekStart: string; today: string; events: readonly ScheduleEvent[]; sessions: readonly ScheduleSession[];
  calendarMessage?: string; playerMessage?: string; snapshot?: boolean;
};

export function ScheduleTeamWeek({ players, teamMessage, ...props }: Omit<WeekProps, "sessions" | "playerMessage"> & {
  players: readonly SchedulePlayerWeek[]; teamMessage?: string;
}) {
  return <ScheduleWeek {...props} players={players} sessions={[]} playerMessage={teamMessage}/>;
}

export function ScheduleWeek({ weekStart, today, events, sessions, players, calendarMessage, playerMessage, snapshot = false }:
  WeekProps & {players?: readonly SchedulePlayerWeek[]}) {
  const limited = players?.filter(player => player.message) ?? [];
  function workOn(date: string | null) {
    if (players) {
      const groups = teamWork(players, date);
      return groups.length ? <ul>{groups.map(group => <AssignmentGroup key={group.title} group={group}/>)}</ul> : null;
    }
    const rows = sessions.filter(session => session.date === date);
    return rows.length ? <ul>{rows.map(session => <li className="cr-schedule-work" key={session.id}>
      <strong>{session.title}</strong><WorkStatus session={session}/>
    </li>)}</ul> : null;
  }
  const homework = workOn(null);
  return <>
    {calendarMessage && <p className="cr-schedule-notice" role="status"><b>Team calendar</b> · {calendarMessage}</p>}
    {playerMessage && <p className="cr-schedule-notice" role="status"><b>PoseTek work</b> · {playerMessage}</p>}
    {limited.length > 0 && <details className="cr-schedule-coverage">
      <summary>Schedule updates for {limited.length} {limited.length === 1 ? "player" : "players"}</summary>
      <ul>{limited.map(player => <li key={player.id}><b>{player.name}</b> · {player.message}</li>)}</ul>
    </details>}
    <table className="cr-schedule-agenda" aria-label="Team calendar and PoseTek sessions">
      <thead><tr><th scope="col">Day</th><th scope="col">Team calendar</th><th scope="col">PoseTek work</th></tr></thead>
      <tbody>{Array.from({ length: 7 }, (_, offset) => {
        const date = addDays(weekStart, offset);
        const day = asDate(date);
        const teamEvents = events.filter(event => event.date === date);
        const work = workOn(date);
        return <tr key={date} data-current={date === today || undefined}>
          <th scope="row"><time dateTime={date}><strong>{weekday.format(day)}</strong> {monthDay.format(day)}</time>
            {date === today && <small>{snapshot ? "Report day" : "Today"}</small>}</th>
          <td>{teamEvents.length > 0 ? <ul>{teamEvents.map((event, i) => <li key={i}>
            <strong>{event.title}</strong>
            <small>{event.kind === "game" ? "Game" : "Training"}{event.startTime && " · " + eventTime(event.startTime)}
              {event.startTime && event.endTime && " – " + eventTime(event.endTime)}</small>
          </li>)}</ul> : <span className="cr-schedule-empty">{calendarMessage ? "—" : "No team event"}</span>}</td>
          <td>{work ?? <span className="cr-schedule-empty">{playerMessage ? "—" : limited.length ? "No confirmed session" : "No dated session"}</span>}</td>
        </tr>;
      })}</tbody>
    </table>
    <section className="cr-schedule-homework" aria-label="Weekly homework">
      <h4>Weekly homework</h4>
      {homework ? <><p>Complete any day this week.</p>{homework}</>
        : <p>{playerMessage || (limited.length ? "No homework in the available schedules." : "No weekly homework assigned.")}</p>}
    </section>
  </>;
}

export function SnapshotSchedule({ team }: { team: SharedTeam }) {
  const schedule = team.schedule;
  if (!schedule?.weeks.length) return <p className="cr-schedule-notice">This report has no published schedule. Open your signed-in coach report to see current assignments.</p>;
  const players = team.athletes.map((athlete, i) => ({ id: String(i), name: athlete.name }));
  const weekDates = schedule.weeks.map(week => week.weekStart).sort();
  return <ScheduleBrowser players={players} today={schedule.asOf} timezone={schedule.timezone} firstWeek={weekDates[0]} lastWeek={weekDates.at(-1)}>
    {({ weekStart, playerId }) => {
      const week = schedule.weeks.find(item => item.weekStart === weekStart);
      if (!week) return <p className="cr-schedule-notice">No schedule was published for this week.</p>;
      if (playerId === "") return <ScheduleTeamWeek weekStart={weekStart} today={schedule.asOf} snapshot events={week.events}
        players={players.map((player, i) => {
          const published = week.players[i];
          return published?.playerName === player.name
            ? { ...player, sessions: published.sessions }
            : { ...player, sessions: [], message: "No published schedule for this player." };
        })}/>;
      const player = week.players[Number(playerId)];
      const matches = player && player.playerName === players[Number(playerId)]?.name;
      return <ScheduleWeek weekStart={weekStart} today={schedule.asOf} snapshot events={week.events}
        sessions={matches ? player.sessions : []} playerMessage={matches ? undefined : "No published schedule for this player."}/>;
    }}
  </ScheduleBrowser>;
}
