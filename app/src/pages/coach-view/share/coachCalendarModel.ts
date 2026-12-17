import type { WeekView } from "../../organization-leader/CalendarView";
import { calendarWeek, weekDates } from "../../organization-leader/leaderCalendarModel";
import type { LeaderScheduleEvent } from "../../organization-leader/leaderSchedule";
import type { ScheduleEvent, ScheduleSession } from "./scheduleModel";

export type SchedulePlayerWeek = { id: string; name: string; sessions: readonly ScheduleSession[]; message?: string };
export type Group = { title: string; members: { id: string; name: string; work: ScheduleSession[] }[] };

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

export type CoachEvent = LeaderScheduleEvent & { group?: Group };
export type ReviewPlan = {
  proposals?: { date: string; title: string; minutes: number | null; detail: string }[];
  notes?: string[];
};
export type CoachWeek = ReviewPlan & {
  weekStart: string; events: readonly ScheduleEvent[]; players: readonly SchedulePlayerWeek[];
};

/** Only the coach's already verified roster or published snapshot supplies the calendar. */
export function coachWeekView(week: CoachWeek, playerId: string, timezone: string, status: WeekView["status"]): WeekView {
  const players = playerId ? week.players.filter(player => player.id === playerId) : week.players;
  const events: CoachEvent[] = week.events.map(event => ({
    date: event.date, kind: event.kind === "game" ? "game" : "practice", label: event.title, source: "dated",
    startTime: event.startTime, endTime: event.endTime, timezone, playerCount: null,
  }));
  const dates = weekDates(week.weekStart);
  // Proposals are review material, never evidence of delivery or a named player's work.
  if (!playerId) for (const item of week.proposals ?? []) {
    if (!dates.includes(item.date) || !item.title.trim()) continue;
    events.push({
      date: item.date, kind: "programTraining", source: "programPlan", timezone,
      startTime: null, endTime: null, playerCount: null,
      workouts: [{ title: item.title, minutes: item.minutes, intent: item.detail, playerCount: null, blocks: [] }],
    });
  }
  for (const date of [...dates, null]) {
    for (const group of teamWork(players, date)) {
      const durations = new Set(group.members.flatMap(member => member.work.map(session => session.minutes)));
      const minutes = durations.size === 1 ? group.members[0].work[0].minutes : null;
      events.push({
        date, kind: "programTraining", source: "assigned", trainingType: date === null ? "homework" : "assigned",
        startTime: null, endTime: null, timezone, playerCount: group.members.length, group,
        workouts: [{ title: group.title, minutes, playerCount: group.members.length, intent: null, blocks: [] }],
      });
    }
  }
  return { week: calendarWeek(week.weekStart, { events, calendarStatus: "available" }),
    status: status === "ready" && players.some(player => player.message) ? "partial" : status };
}
