import { cloud } from "../../lib/firebase";
import { realDay, reportWeek, type CoachOutreach } from "./leaderReport";
import { shiftDate } from "../insights/lib/expandedQuery";

export type ReminderScope = { organizationId: string; teamId: string | null; weekStart: string; adminPreview?: boolean };
export type WeeklyOutreach = CoachOutreach & {
  reminderCount: number | null; textsSent: number | null; textsDelivered: number | null;
  missingContactPlayers: number | null; optedOutPlayers: number | null;
  weeklyStatus: "none" | "partial" | "complete" | "empty" | "unknown";
};
export type StaffTest = {
  id: string; atMs: number; body: string | null; status: "pending" | "sent" | "delivered" | "failed";
  teamId: string; teamName: string; coachName: string;
};
export type WeeklyReport = ReminderScope & {
  weekEnd: string; asOfMillis: number; coachActivity: { outreach: WeeklyOutreach[]; unavailable?: boolean }; staffTests: StaffTest[];
};
export type HistoryScope = ReminderScope & { historyCoachUid: string; teamId: string };
export type ReminderMessage = {
  id: string; atMs: number; body: string | null; status: StaffTest["status"] | "queued" | "partial";
  textsSent: number; textsDelivered: number;
};
export type ReminderHistory = HistoryScope & { messages: ReminderMessage[]; nextCursor: string | null };

async function readReminders(scope: ReminderScope, history?: { historyCoachUid: string; cursor?: string }) {
  const { organizationId, teamId, weekStart, adminPreview } = scope;
  if (!organizationId || !realDay(weekStart) || reportWeek(weekStart, weekStart).startDate !== weekStart
    || (history && (!history.historyCoachUid || !teamId))) throw new Error("Invalid reminder scope");
  const { data } = await cloud.httpsCallable("getOrganizationLeaderReport", { timeout: 540_000 })({
    organizationId, ...(teamId && { teamId }), remindersOnly: true, weekStart, ...(adminPreview && { adminPreview: true }), ...history,
  });
  if (!data || data.organizationId !== organizationId || data.teamId !== teamId || data.weekStart !== weekStart) {
    throw new Error("Reminder report does not match the selection");
  }
  return data;
}

export async function getWeeklyReminders(scope: ReminderScope): Promise<WeeklyReport> {
  const data = await readReminders(scope) as WeeklyReport;
  const validTeam = (item: { teamId: string }) => !!item.teamId && (!scope.teamId || item.teamId === scope.teamId);
  if (data.weekEnd !== shiftDate(scope.weekStart, 6) || !Number.isFinite(data.asOfMillis)
    || !Array.isArray(data.coachActivity?.outreach) || !Array.isArray(data.staffTests)
    || !data.coachActivity.outreach.every(row => validTeam(row) && row.coachUid)
    || !data.staffTests.every(validTeam)) throw new Error("Invalid weekly report");
  return data;
}

export async function getReminderHistory(scope: HistoryScope, cursor?: string): Promise<ReminderHistory> {
  const data = await readReminders(scope, { historyCoachUid: scope.historyCoachUid, ...(cursor && { cursor }) }) as ReminderHistory;
  if (data.historyCoachUid !== scope.historyCoachUid || !Array.isArray(data.messages)
    || (data.nextCursor !== null && (typeof data.nextCursor !== "string" || !data.nextCursor || data.nextCursor === cursor))) {
    throw new Error("Invalid reminder history");
  }
  return data;
}
