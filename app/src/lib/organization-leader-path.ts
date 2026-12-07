import { dateInZone } from "../pages/insights/lib/expandedQuery";
import { scheduleMonday } from "./organization-leader-dates";

export const ORGANIZATION_LEADER_PATH = "/organization/leader";
export const scheduleDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type LeaderScheduleDay = typeof scheduleDays[number];
export type LeaderNavigation = {
  view: "overview" | "schedule" | "coaches" | "recovery";
  weekStart: string;
  day: LeaderScheduleDay | null;
  teamId: string | null;
};

function single(params: URLSearchParams, key: string) {
  const values = params.getAll(key);
  return values.length === 1 ? values[0] : null;
}

function scopeId(value: string | null) {
  return value && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
}

/** Authority and current organization membership are checked by the reporting service. */
export function readAdminLeaderOrganization(search: string): string | null {
  return scopeId(single(new URLSearchParams(search), "organizationId"));
}

export function readLeaderNavigation(search: string, today: string, adminPreview = false): LeaderNavigation {
  const params = new URLSearchParams(search);
  const tab = single(params, "view");
  const view = tab === "schedule" || tab === "coaches" || (tab === "recovery" && !adminPreview) ? tab : "overview";
  const day = single(params, "day");
  return {
    view,
    weekStart: scheduleMonday(single(params, "week") ?? "") ?? scheduleMonday(today)!,
    day: scheduleDays.find(value => value === day) ?? null,
    teamId: scopeId(single(params, "teamId")),
  };
}

export function leaderNavigationSearch(search: string, next: LeaderNavigation): string {
  const params = new URLSearchParams(search);
  if (next.view === "overview") params.delete("view");
  else params.set("view", next.view);
  if (next.teamId) params.set("teamId", next.teamId);
  else params.delete("teamId");
  if (next.view === "schedule") params.set("week", next.weekStart);
  else params.delete("week");
  if (next.view === "schedule" && next.day) params.set("day", next.day);
  else params.delete("day");
  return params.size ? "?" + params.toString() : "";
}

export function readLeaderReportPreset(search: string) {
  const preset = single(new URLSearchParams(search), "period");
  return preset === "all" || preset === "last7" ? preset : null;
}

export function adminLeaderDashboardPath(organizationId: string, search = ""): string {
  const query = new URLSearchParams({ organizationId });
  const period = readLeaderReportPreset(search);
  if (period) query.set("period", period);
  const state = readLeaderNavigation(search, dateInZone(new Date(), "America/Los_Angeles"), true);
  return ORGANIZATION_LEADER_PATH + leaderNavigationSearch(query.toString(), state);
}
