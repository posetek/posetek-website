import { realDay, type Dates } from "../../lib/organization-leader-dates";
import { cloud } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import { dateInZone, shiftDate } from "../insights/lib/expandedQuery";

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const formatDay = (day: string) => dayFormat.format(new Date(day + "T12:00:00Z"));
export const LEADER_TIMEZONE = "America/Los_Angeles";
export { realDay, reportWeek, type Dates } from "../../lib/organization-leader-dates";
type LeaderScope = { organizationId: string; teamId: string | null };
type ReportPeriod = (Dates & { period?: undefined }) | { period: "allTime" };
export type LeaderQuery = LeaderScope & ReportPeriod & { includeActivePlayers?: true };
export type Team = { id: string; name: string };
export type Metrics = {
  roster: number;
  activePlayers: number | null;
  returningPlayers: number | null;
  collectedPlayers: number | null;
  activeMinutes: number | null;
  workoutsStarted: number | null;
  workoutsCompleted: number | null;
  usageComplete?: boolean;
  workoutsComplete?: boolean;
  recordedMinutes: number | null;
  estimatedMinutes: number | null;
};
export function availableMetrics(row: Metrics) {
  const measured = row.usageComplete !== false && (row.collectedPlayers !== 0 || row.roster === 0);
  return {
    ...row,
    activePlayers: measured ? row.activePlayers : null,
    returningPlayers: measured ? row.returningPlayers : null,
    activeMinutes: measured ? row.activeMinutes : null,
    collectedPlayers: row.usageComplete === false ? null : row.collectedPlayers,
    ...(row.workoutsComplete === false ? { workoutsStarted: null, workoutsCompleted: null, estimatedMinutes: null, recordedMinutes: null } : {}),
  };
}

export type TeamMetrics = Metrics & { teamId: string | null; teamName: string };
export type ActivePlayerRow = {
  teamId: string | null; displayName: string; activeMinutes: number; lastActiveDate: string | null;
};
export type TeamPlayerRow = {
  teamId: string; displayName: string;
  signIn: { status: "recorded" | "none" | "unlinked" | "unknown"; lastSignInAtMillis: number | null };
  activeMinutes: number | null; lastActiveDate: string | null;
  workoutsStarted: number | null; workoutsCompleted: number | null;
};
type Coverage = {
  coverage: "complete" | "partial" | "unavailable";
  coverageRanges?: Dates[];
  coverageStartDate?: string | null;
  coverageEndDate?: string | null;
};
export type CoachOutreach = Coverage & {
  coachUid: string; coachName: string; teamId: string; teamName: string;
  sentPlayers: number | null; deliveredPlayers: number | null; rosterPlayers: number | null;
  unavailablePlayers: number | null; eligibilityUnknownPlayers?: number | null; lastSentAtMs: number | null;
  assignmentRanges?: Dates[];
  assignmentStartDate?: string | null; assignmentEndDate?: string | null;
};
export type CoachTime = Coverage & { coachUid: string; coachName: string; activeMinutes: number | null };
export type LeaderDay = {
  date: string;
  activePlayers: number | null; collectedPlayers: number | null;
  activeMinutes: number | null; webMinutes: number | null; iosMinutes: number | null;
  featureMinutes?: Record<string, number> | null;
  workoutsStarted: number | null; workoutsCompleted: number | null; recordedMinutes: number | null;
};
type EngagementStatus = "returning" | "active" | "inactive" | "notCollected";
type WorkoutStatus = "completed" | "inProgress" | "endedEarly" | "abandoned" | "none";
type WorkoutOutcome = Exclude<WorkoutStatus, "none"> | "unknown";
export type LeaderBreakdowns = {
  usage: {
    statuses: Record<EngagementStatus, number> | null;
    webMinutes: number | null; iosMinutes: number | null; overlapMinutes: number | null;
    featureMinutes: Record<string, number> | null;
  };
  workouts: {
    statuses: Record<WorkoutStatus, number> | null; outcomes: Record<WorkoutOutcome, number> | null;
    types: { key: string; started: number; completed: number }[] | null;
  };
};
export type LeaderReport = LeaderScope & Dates & {
  period?: "allTime";
  organizationName: string; teams: Team[]; totals: Metrics; teamRows: TeamMetrics[];
  playerRows?: TeamPlayerRow[];
  activePlayerRows?: ActivePlayerRow[] | null;
  asOfMillis?: number; daily?: LeaderDay[]; breakdowns?: LeaderBreakdowns;
  coachActivity: { unavailable?: boolean; outreach: CoachOutreach[]; ranking: CoachTime[] };
};
export type RecoveryPlayer = { id: string; firstName: string; lastName: string };

export function reportDates(days: number, today = dateInZone(new Date(), LEADER_TIMEZONE)): Dates {
  return { startDate: shiftDate(today, 1 - days), endDate: today };
}

export function validReportDates(dates: Dates, today: string) {
  return realDay(dates.startDate) && realDay(dates.endDate) && dates.startDate <= dates.endDate && dates.endDate <= today
    && (dates.startDate >= shiftDate(today, -364) || dates.startDate >= shiftDate(dates.endDate, -6));
}

// Reject a stale, incomplete or incorrectly scoped response before a row reaches the page.
export function checkReport(report: LeaderReport, expected: LeaderQuery) {
  if (!report || report.organizationId !== expected.organizationId || report.teamId !== expected.teamId
    || report.period !== expected.period || !report.totals
    || !Array.isArray(report.teams) || !Array.isArray(report.teamRows)
    || !Array.isArray(report.coachActivity?.outreach) || !Array.isArray(report.coachActivity?.ranking)) {
    throw new Error("Report scope unavailable");
  }
  if (expected.period === "allTime") {
    if (!realDay(report.startDate) || !realDay(report.endDate) || report.startDate > report.endDate) {
      throw new Error("Report dates unavailable");
    }
  } else if (report.startDate !== expected.startDate || report.endDate !== expected.endDate) {
    throw new Error("Report dates unavailable");
  }
  if (report.playerRows !== undefined && (!expected.teamId || !Array.isArray(report.playerRows)
    || report.playerRows.length !== report.totals.roster
    || report.playerRows.some(row => !row || row.teamId !== expected.teamId || typeof row.displayName !== "string"))) {
    throw new Error("Player roster scope unavailable");
  }
  if (report.activePlayerRows != null) {
    const teamIds = new Set(report.teams.map(team => team.id));
    if (!expected.includeActivePlayers || !Array.isArray(report.activePlayerRows)
      || report.activePlayerRows.length !== availableMetrics(report.totals).activePlayers
      || report.activePlayerRows.some(row => !row || typeof row.displayName !== "string" || !row.displayName.trim()
        || !Number.isFinite(row.activeMinutes) || row.activeMinutes <= 0
        || (row.teamId !== null && !teamIds.has(row.teamId)) || (expected.teamId !== null && row.teamId !== expected.teamId)
        || (row.lastActiveDate !== null && (!realDay(row.lastActiveDate) || row.lastActiveDate < report.startDate || row.lastActiveDate > report.endDate)))) {
      throw new Error("Active player scope unavailable");
    }
  }
  if (expected.teamId && (!report.teams.some(team => team.id === expected.teamId)
    || report.teamRows.some(row => row.teamId !== expected.teamId)
    || report.coachActivity.outreach.some(row => row.teamId !== expected.teamId))) {
    throw new Error("Report team unavailable");
  }
  return report;
}

export async function getLeaderReport(query: LeaderQuery, adminPreview = false) {
  const { organizationId, teamId } = query;
  const period = query.period === "allTime" ? { period: "allTime" } : { startDate: query.startDate, endDate: query.endDate };
  const result = await cloud.httpsCallable("getOrganizationLeaderReport", { timeout: 540_000 })({
    organizationId, ...(teamId ? { teamId } : {}), ...period, ...(adminPreview ? { adminPreview: true } : {}),
    ...(query.includeActivePlayers && { includeActivePlayers: true }),
  });
  return checkReport(result.data as LeaderReport, query);
}

export async function getRecoveryPlayers(organizationId: string) {
  const result = await clubCall<{ organizationId: string; players: RecoveryPlayer[] }>("getOrganizationLeaderRecoveryPlayers", { organizationId });
  if (result?.organizationId !== organizationId || !Array.isArray(result.players)) throw new Error("Player lookup unavailable");
  return result.players;
}
