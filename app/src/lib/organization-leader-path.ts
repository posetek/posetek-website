import { dateInZone } from "../pages/insights/lib/expandedQuery";
import { scheduleMonday } from "./organization-leader-dates";

export const ORGANIZATION_LEADER_PATH = "/organization/leader";
export type LeaderNavigation = {
  view: "overview" | "schedule" | "coaches" | "recovery";
  /** Monday of the schedule week; the calendar shows the month of that week's Thursday. */
  weekStart: string;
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

/** The dashboard opens on the calendar: an address that names no tab, or one this visitor cannot open, shows the schedule. */
export function readLeaderNavigation(search: string, today: string, adminPreview = false): LeaderNavigation {
  const params = new URLSearchParams(search);
  const tab = single(params, "view");
  const view = tab === "overview" || tab === "coaches" || (tab === "recovery" && !adminPreview) ? tab : "schedule";
  // Earlier links may carry a weekday (`day`); it is ignored and dropped when the link is repaired.
  return {
    view,
    weekStart: scheduleMonday(single(params, "week") ?? "") ?? scheduleMonday(today)!,
    teamId: scopeId(single(params, "teamId")),
  };
}

export function leaderNavigationSearch(search: string, next: LeaderNavigation): string {
  const params = new URLSearchParams(search);
  params.set("view", next.view);
  if (next.teamId) params.set("teamId", next.teamId);
  else params.delete("teamId");
  if (next.view === "schedule") params.set("week", next.weekStart);
  else params.delete("week");
  params.delete("day");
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
  // An address that does not ask for the schedule by name stays short; the dashboard then opens on the calendar and writes this week itself.
  if (state.view === "schedule" && single(new URLSearchParams(search), "view") !== "schedule") {
    if (state.teamId) query.set("teamId", state.teamId);
    return ORGANIZATION_LEADER_PATH + "?" + query.toString();
  }
  return ORGANIZATION_LEADER_PATH + leaderNavigationSearch(query.toString(), state);
}
