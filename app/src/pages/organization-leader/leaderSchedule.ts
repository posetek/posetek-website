import { cloud } from "../../lib/firebase";
import { shiftDate } from "../insights/lib/expandedQuery";
import { realDay, reportWeek } from "./leaderReport";

type ScheduleStatus = "available" | "notSet" | "partial";
export type LeaderScheduleEvent = {
  date: string | null;
  kind: "practice" | "game" | "thirdDay" | "programTraining";
  source: "dated" | "recurring" | "reviewedPlan" | "assigned" | "programPlan";
  label?: string | null;
  field?: string | null;
  fieldSource?: "reviewedPlan";
  shared?: boolean;
  trainingType?: "assigned" | "homework";
  timezone: string;
  startTime: string | null;
  endTime: string | null;
  playerCount: number | null;
};
export type LeaderScheduleTeam = {
  id: string;
  name: string;
  coaches: string[];
  calendarStatus: ScheduleStatus;
  trainingStatus: ScheduleStatus | "planned";
  practiceNotes?: string[];
  events: LeaderScheduleEvent[];
};
export type LeaderSchedule = {
  organizationId: string;
  teamId: string | null;
  weekStart: string;
  teams: LeaderScheduleTeam[];
};

// Complete Monday–Sunday weeks supported by the callable's four-digit ISO calendar.
export const firstScheduleDay = "0001-01-01";
export const lastScheduleDay = "9999-12-26";

export function scheduleMonday(day: string) {
  if (!realDay(day) || day < firstScheduleDay || day > lastScheduleDay) return null;
  return reportWeek(day, day).startDate;
}

type Scope = Pick<LeaderSchedule, "organizationId" | "teamId" | "weekStart">;
const isStatus = (value: unknown) => value === "available" || value === "notSet" || value === "partial";
const isClock = (value: unknown) => value === null || typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

function validEvent(event: LeaderScheduleEvent, first: string, last: string) {
  if (!event) return false;
  const training = event.kind === "thirdDay" || event.kind === "programTraining";
  const calendar = event.kind === "practice" || event.kind === "game";
  const planned = event.source === "programPlan" && event.kind === "thirdDay" && event.date !== null && event.playerCount === null;
  const sourceMatches = training ? event.source === "assigned" || planned : calendar && ["dated", "recurring", "reviewedPlan"].includes(event.source);
  return sourceMatches
    && (event.date === null ? training : typeof event.date === "string" && realDay(event.date) && event.date >= first && event.date <= last)
    && typeof event.timezone === "string" && event.timezone.length > 0 && isClock(event.startTime) && isClock(event.endTime)
    && (event.playerCount === null || Number.isSafeInteger(event.playerCount) && event.playerCount >= 0)
    && (event.field == null || typeof event.field === "string") && (event.label == null || typeof event.label === "string")
    && (event.shared === undefined || typeof event.shared === "boolean");
}

export function checkLeaderSchedule(data: LeaderSchedule, scope: Scope) {
  if (!data || data.organizationId !== scope.organizationId || data.teamId !== scope.teamId || data.weekStart !== scope.weekStart
    || scheduleMonday(scope.weekStart) !== scope.weekStart || !Array.isArray(data.teams)) {
    throw new Error("Schedule scope unavailable");
  }
  const last = shiftDate(scope.weekStart, 6);
  const ids = new Set<string>();
  for (const team of data.teams) {
    if (!team || typeof team.id !== "string" || !team.id || ids.has(team.id) || (scope.teamId !== null && team.id !== scope.teamId)
      || typeof team.name !== "string" || !team.name || !Array.isArray(team.coaches) || !team.coaches.every(name => typeof name === "string")
      || (team.practiceNotes !== undefined && (!Array.isArray(team.practiceNotes) || !team.practiceNotes.every(note => typeof note === "string")))
      || !isStatus(team.calendarStatus) || (!isStatus(team.trainingStatus) && team.trainingStatus !== "planned")
      || !Array.isArray(team.events) || !team.events.every(event => validEvent(event, scope.weekStart, last))) {
      throw new Error("Schedule data unavailable");
    }
    ids.add(team.id);
  }
  if (scope.teamId !== null && !ids.has(scope.teamId)) throw new Error("Team schedule unavailable");
  return data;
}

export async function getLeaderSchedule(scope: Scope, adminPreview: boolean) {
  const result = await cloud.httpsCallable("getOrganizationLeaderSchedule", { timeout: 540_000 })({
    organizationId: scope.organizationId, weekStart: scope.weekStart,
    ...(scope.teamId ? { teamId: scope.teamId } : {}), ...(adminPreview ? { adminPreview: true } : {}),
  });
  return result.data as LeaderSchedule;
}
