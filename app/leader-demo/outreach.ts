import type { HistoryScope, ReminderMessage, ReminderScope, WeeklyOutreach, WeeklyReport } from "../src/pages/organization-leader/weeklyReminderReport";
import { dateInZone, shiftDate } from "../src/pages/insights/lib/expandedQuery";
import { scheduleMonday } from "../src/lib/organization-leader-dates";
import { teams } from "./club";

const day = 86_400_000;
const messages = [
  "This week’s extra session is ready. Spend 20 minutes on your first touch and bring a ball to practice.",
  "Remember to log your third-day workout in PoseTek. We’ll build on it at our next practice.",
  "Find a wall and practise receiving on both feet. Start slowly and try to keep your head up.",
  "Please finish your extra session before our next practice. Take a break between sets and log your work.",
  "This week’s focus is ball control. Take ten minutes on each foot and let me know how it goes.",
];

function teamWeek(index: number, weekStart: string, now: number) {
  const team = teams[index];
  const roster = team.players.length;
  const currentWeek = scheduleMonday(dateInZone(new Date(now), "America/Los_Angeles"))!;
  const weeksAgo = Math.round((Date.parse(currentWeek) - Date.parse(weekStart)) / (7 * day));
  // Rotate scenarios over the season. This week includes both worked examples.
  const scenario = (index + weeksAgo) % teams.length;
  const contacted = [roster - 2, roster, 0, roster - 5, roster - 3][scenario];
  const missing = [1, 0, 1, 2, 2][scenario];
  const optedOut = [1, 0, 0, 1, 1][scenario];
  const count = [2, 1, 0, 1, 2][scenario];
  const monday = Date.parse(weekStart + "T08:00:00Z");
  const history: ReminderMessage[] = [];
  for (let action = 0; action < count; action++) {
    const pending = scenario === 1 ? 0 : action + 1;
    const planned = monday + (10 + 24 * action + index) * 3_600_000;
    const elapsed = Math.max(0, now - monday);
    history.unshift({
      id: [team.id, weekStart, action].join("-"),
      atMs: Math.min(planned, monday + Math.floor(elapsed * (action + 1) / (count + 1))),
      body: `Hi team, Coach ${team.coachName.split(" ")[0]} here. ${messages[(index + action + weeksAgo) % messages.length]}`,
      status: pending ? "partial" : "delivered", textsSent: contacted, textsDelivered: contacted - pending,
    });
  }
  const outreach: WeeklyOutreach = {
    coachUid: team.coachUid, coachName: team.coachName, teamId: team.id, teamName: team.name,
    rosterPlayers: roster, sentPlayers: contacted, deliveredPlayers: history.at(-1)?.textsDelivered ?? 0,
    reminderCount: count, textsSent: count * contacted,
    textsDelivered: history.reduce((sum, item) => sum + item.textsDelivered, 0),
    missingContactPlayers: missing, optedOutPlayers: optedOut, unavailablePlayers: missing + optedOut,
    lastSentAtMs: history[0]?.atMs ?? monday - 7 * day + (10 + index) * 3_600_000,
    weeklyStatus: !contacted ? "none" : contacted === roster ? "complete" : "partial",
    coverage: "complete", assignmentStartDate: weekStart, assignmentEndDate: shiftDate(weekStart, 6),
  };
  return { outreach, history };
}

export function weeklyReport(scope: ReminderScope, now = Date.now()): WeeklyReport {
  const rows = teams.map((_, index) => teamWeek(index, scope.weekStart, now).outreach);
  return {
    ...scope, weekEnd: shiftDate(scope.weekStart, 6), asOfMillis: now, staffTests: [],
    coachActivity: { outreach: rows.filter(row => !scope.teamId || scope.teamId === row.teamId) },
  };
}

export function messageHistory(scope: HistoryScope) {
  const index = teams.findIndex(team => team.id === scope.teamId && team.coachUid === scope.historyCoachUid);
  if (index < 0) throw new Error("Unknown demo assignment");
  return { ...scope, messages: teamWeek(index, scope.weekStart, Date.now()).history, nextCursor: null };
}
